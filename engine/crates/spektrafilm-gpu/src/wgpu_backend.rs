/// wgpu compute backend — dispatches WGSL shaders on GPU via Metal/Vulkan/DX12.

#[cfg(feature = "wgpu-backend")]
use std::borrow::Cow;
#[cfg(feature = "wgpu-backend")]
use std::collections::HashMap;

#[cfg(feature = "wgpu-backend")]
use spektrafilm_math::image::ImageBuf;

#[cfg(feature = "wgpu-backend")]
use crate::{ComputeBackend, Lut3D, cpu_backend};

/// 1-D workgroup size of the per-pixel shaders: WebGPU's guaranteed 256 invocations (65535 groups: 16.7 MP a dispatch; the app
/// renders bigger frames in tiles).
#[cfg(feature = "wgpu-backend")]
const WG_1D: u32 = 256;

/// Every buffer a frame creates goes through these. On native, dropping a
/// `wgpu::Buffer` frees it. On the web (wgpu 24 webgpu backend) `Drop` is a
/// no-op: GPU memory is only reclaimed on `destroy()` or when the JS GC
/// collects the GPUBuffer. And even with `destroy()`, WebKit frees in its GPU
/// process asynchronously, so allocating ~10 full-frame buffers per render
/// (~400 MB/frame at 3 MP while a slider moves) outruns it until iOS kills
/// the tab. So on wasm a frame's buffers are POOLED: at frame end
/// (`release_frame_buffers`) they become free for the next frame, which
/// takes same-usage ones of at least the asked size back (cleared on the GPU
/// first, so they read exactly like fresh zero-initialised buffers). A reused
/// buffer can be larger than asked (export tiles differ in size, see
/// `POOL_MAX_SLACK`): maps use only the asked part (`UsedRange`), bindings the
/// whole buffer (the shaders take their sizes from their params, none asks
/// `arrayLength`), so a binding does not change with the tile's size. Pooled
/// buffers their role outgrew (another photo) are destroyed then. Poolable:
/// COPY_DST (a reused buffer may be cleared by a copy command) and not mapped
/// at creation.
///
/// Small buffers with contents (uniforms, kernels, curves) are kept too, one per
/// role and use in the frame, and rewritten when their contents change; and with
/// every buffer staying the same from render to render so do the BIND GROUPS,
/// which are kept by what they bind (`BindKey`). WebGPU cannot free a bind group
/// and WebKit keeps what one holds until a garbage collection (`alloc_preview`):
/// until 6.14 each render made 34 bind groups and 49 buffers, a 10 MP export 432
/// and 481.
///
/// A request takes back first the buffer that had its role (its label) last
/// frame, whatever its size, then the smallest other one within
/// `POOL_MAX_SLACK`. Roles keep their buffers so that a mid-size request
/// does not take a smaller role's buffer and leave a large one unused (the
/// packed RGBA8 output has the image buffers' usage: by size alone, export
/// tiles traded buffers between roles and reallocated some).
#[cfg(feature = "wgpu-backend")]
trait TrackedCreate {
    fn create_buffer_t(&self, desc: &wgpu::BufferDescriptor<'_>) -> wgpu::Buffer;
    /// Like `create_buffer_t` for a buffer the frame overwrites completely
    /// before reading any of it: a reused one is not zeroed.
    fn create_buffer_overwritten_t(&self, desc: &wgpu::BufferDescriptor<'_>) -> wgpu::Buffer;
    fn create_buffer_init_t(&self, desc: &wgpu::util::BufferInitDescriptor<'_>) -> wgpu::Buffer;
    fn create_bind_group_t(&self, desc: &wgpu::BindGroupDescriptor<'_>) -> wgpu::BindGroup;
}

/// Another role's free buffer is reused for a request of at least
/// 1 / POOL_MAX_SLACK of its size: it bounds what a small request (a
/// downsampled grid, a 16-byte stand-in) can take of a full-frame buffer.
/// A role's own buffer has no such bound: it is the same stage at another
/// size, and holds no more than the pool already held. The export renders
/// 1024 px tiles plus a 128 px overlap (web/app.js EXPORT_TILE, EXPORT_PAD),
/// so consecutive tiles differ in size (1152 to 1280 px a side, edge tiles
/// down to 129) and an exact-size pool reused none of their buffers (~11
/// full-frame ones allocated per tile); now every tile reuses the preview's
/// (2000 px long side, web/lib/util.js PREVIEW_LONG_SIDE). A choice, not a
/// measurement.
#[cfg(all(feature = "wgpu-backend", target_arch = "wasm32"))]
const POOL_MAX_SLACK: u64 = 4;

#[cfg(all(feature = "wgpu-backend", target_arch = "wasm32"))]
#[derive(Default)]
struct BufferPool {
    queue: Option<wgpu::Queue>,
    /// Not poolable: destroyed at frame end.
    transient: Vec<wgpu::Buffer>,
    /// Small buffers with contents, by role (the label), usage and how many of that role the frame had already asked for.
    filled: HashMap<(String, wgpu::BufferUsages, u32), StaticBuf>,
    /// How many of each role this frame has asked for (`begin_frame`).
    filled_uses: HashMap<String, u32>,
    /// The bind groups, by what they bind. One goes when a buffer or texture of its goes (`unbind`).
    binds: HashMap<BindKey, wgpu::BindGroup>,
    /// Poolable buffers handed out during the current frame, with their role
    /// (the label asked).
    used: Vec<(wgpu::Buffer, String)>,
    /// Those of `used` larger than asked, with the asked size (`UsedRange`).
    larger: Vec<(wgpu::Buffer, u64)>,
    /// Left by the earlier frames with their roles, available for reuse.
    free: Vec<(wgpu::Buffer, String)>,
    /// Roles that got a new buffer this frame: none of their free ones fitted.
    outgrown: Vec<String>,
    /// While `batching`, reused buffers that must read as zero are queued here
    /// (with the asked size of a larger one, see `asked_size`) and cleared
    /// inside the frame's command encoder (`flush_pending_clears`) instead of
    /// one submit each.
    batching: bool,
    pending_clears: Vec<(wgpu::Buffer, Option<u64>)>,
    /// Bytes of frame buffers and textures destroyed so far (`WgpuBackend::memory`).
    freed: u64,
}

/// What a bind group binds: two of the same key are the same.
#[cfg(all(feature = "wgpu-backend", target_arch = "wasm32"))]
#[derive(PartialEq, Eq, Hash)]
struct BindKey {
    layout: wgpu::BindGroupLayout,
    entries: Vec<(u32, Bound)>,
}

#[cfg(all(feature = "wgpu-backend", target_arch = "wasm32"))]
#[derive(PartialEq, Eq, Hash)]
enum Bound {
    /// Buffer, offset, size (None: to its end).
    Buffer(wgpu::Buffer, u64, Option<wgpu::BufferSize>),
    View(wgpu::TextureView),
    Sampler(wgpu::Sampler),
}

#[cfg(all(feature = "wgpu-backend", target_arch = "wasm32"))]
impl BindKey {
    fn of(desc: &wgpu::BindGroupDescriptor<'_>) -> Self {
        let bound = |r: &wgpu::BindingResource<'_>| match r {
            wgpu::BindingResource::Buffer(b) => Bound::Buffer(b.buffer.clone(), b.offset, b.size),
            wgpu::BindingResource::TextureView(v) => Bound::View((*v).clone()),
            wgpu::BindingResource::Sampler(s) => Bound::Sampler((*s).clone()),
            _ => unreachable!("no other binding in the chain"),
        };
        Self { layout: desc.layout.clone(), entries: desc.entries.iter().map(|e| (e.binding, bound(&e.resource))).collect() }
    }
}

/// Bind groups kept at most, then all are dropped and made again: a render uses 34, and the settings and photo slots an app session goes
/// through (scanner, blurs that come and go with the size, the preview's and the export's frame) a few times that. A guard, not a
/// measurement.
#[cfg(all(feature = "wgpu-backend", target_arch = "wasm32"))]
const MAX_BIND_GROUPS: usize = 256;

#[cfg(all(feature = "wgpu-backend", target_arch = "wasm32"))]
impl BufferPool {
    /// Drop the bind groups that hold `buf`, about to be destroyed: they would keep its memory.
    fn unbind(&mut self, buf: &wgpu::Buffer) {
        self.binds.retain(|k, _| !k.entries.iter().any(|(_, b)| matches!(b, Bound::Buffer(x, ..) if x == buf)));
    }

    /// Drop the bind groups that hold a texture (the input pass's): called when one is destroyed.
    fn unbind_textures(&mut self) {
        self.binds.retain(|k, _| !k.entries.iter().any(|(_, b)| matches!(b, Bound::View(_))));
    }

    /// The buffer with `desc`'s contents: the one its role's same use had last frame, rewritten if they changed.
    fn filled(&mut self, device: &wgpu::Device, desc: &wgpu::util::BufferInitDescriptor<'_>) -> wgpu::Buffer {
        let role = desc.label.unwrap_or_default().to_owned();
        let uses = self.filled_uses.entry(role.clone()).or_insert(0);
        let key = (role, desc.usage, *uses);
        *uses += 1;
        let queue = self.queue.as_ref().expect("the queue is set with the device");
        let len = desc.contents.len() as u64;
        if let Some(e) = self.filled.get_mut(&key).filter(|e| e.buf.size() >= len) {
            if e.bytes != desc.contents {
                // In order: the frames that read the old contents are submitted, this one is not yet.
                queue.write_buffer(&e.buf, 0, desc.contents);
                e.bytes.clear();
                e.bytes.extend_from_slice(desc.contents);
            }
            return e.buf.clone();
        }
        // Rounded up: a kernel that grows with its blur keeps its buffer.
        let buf = device.create_buffer(&wgpu::BufferDescriptor {
            label: desc.label,
            size: len.next_power_of_two(),
            usage: desc.usage | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        queue.write_buffer(&buf, 0, desc.contents);
        if let Some(old) = self.filled.insert(key, StaticBuf { bytes: desc.contents.to_vec(), buf: buf.clone() }) {
            self.unbind(&old.buf);
            old.buf.destroy();
        }
        buf
    }
}

#[cfg(all(feature = "wgpu-backend", target_arch = "wasm32"))]
thread_local! {
    static POOL: std::cell::RefCell<BufferPool> = std::cell::RefCell::new(BufferPool::default());
}

#[cfg(feature = "wgpu-backend")]
impl TrackedCreate for wgpu::Device {
    fn create_buffer_t(&self, desc: &wgpu::BufferDescriptor<'_>) -> wgpu::Buffer {
        create_buffer_pooled(self, desc, true)
    }
    fn create_buffer_overwritten_t(&self, desc: &wgpu::BufferDescriptor<'_>) -> wgpu::Buffer {
        create_buffer_pooled(self, desc, false)
    }
    fn create_buffer_init_t(&self, desc: &wgpu::util::BufferInitDescriptor<'_>) -> wgpu::Buffer {
        #[cfg(target_arch = "wasm32")]
        return POOL.with(|p| p.borrow_mut().filled(self, desc));
        #[cfg(not(target_arch = "wasm32"))]
        {
            use wgpu::util::DeviceExt;
            self.create_buffer_init(desc)
        }
    }
    fn create_bind_group_t(&self, desc: &wgpu::BindGroupDescriptor<'_>) -> wgpu::BindGroup {
        #[cfg(target_arch = "wasm32")]
        return POOL.with(|p| {
            let binds = &mut p.borrow_mut().binds;
            let key = BindKey::of(desc);
            if let Some(g) = binds.get(&key) {
                return g.clone();
            }
            if binds.len() >= MAX_BIND_GROUPS {
                binds.clear();
            }
            let g = self.create_bind_group(desc);
            binds.insert(key, g.clone());
            g
        });
        #[cfg(not(target_arch = "wasm32"))]
        self.create_bind_group(desc)
    }
}

#[cfg(feature = "wgpu-backend")]
fn create_buffer_pooled(device: &wgpu::Device, desc: &wgpu::BufferDescriptor<'_>, zero: bool) -> wgpu::Buffer {
    #[cfg(target_arch = "wasm32")]
    {
        let poolable = !desc.mapped_at_creation && desc.usage.contains(wgpu::BufferUsages::COPY_DST);
        return POOL.with(|p| {
            let mut p = p.borrow_mut();
            if poolable {
                let role = desc.label.unwrap_or_default();
                let fits = |(b, r): &(wgpu::Buffer, String)| {
                    b.usage() == desc.usage
                        && b.size() >= desc.size
                        && (r == role || b.size() <= desc.size * POOL_MAX_SLACK)
                };
                // Its role's buffer first, then the smallest that fits.
                let best = p
                    .free
                    .iter()
                    .enumerate()
                    .filter(|(_, e)| fits(e))
                    .min_by_key(|(_, (b, r))| (r != role, b.size()))
                    .map(|(i, _)| i);
                if let Some(i) = best {
                    let (buf, _) = p.free.swap_remove(i);
                    let asked = (buf.size() > desc.size).then_some(desc.size);
                    if let Some(size) = asked {
                        p.larger.push((buf.clone(), size));
                    }
                    // A fresh WebGPU buffer reads as zero; a reused one is cleared to
                    // match (its asked part: all a binding sees).
                    if zero {
                        if p.batching {
                            p.pending_clears.push((buf.clone(), asked));
                        } else if let Some(q) = p.queue.as_ref() {
                            let mut enc = device.create_command_encoder(&Default::default());
                            enc.clear_buffer(&buf, 0, asked);
                            q.submit(Some(enc.finish()));
                        }
                    }
                    p.used.push((buf.clone(), role.to_owned()));
                    return buf;
                }
            }
            let buf = device.create_buffer(desc);
            if poolable {
                let role = desc.label.unwrap_or_default().to_owned();
                p.outgrown.push(role.clone());
                p.used.push((buf.clone(), role))
            } else {
                p.transient.push(buf.clone())
            }
            buf
        });
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        let _ = zero;
        device.create_buffer(desc)
    }
}

/// The part of a buffer its frame asked for: all of it, except a pooled
/// buffer reused for a smaller request (`create_buffer_pooled`). A readback
/// maps exactly that.
#[cfg(feature = "wgpu-backend")]
trait UsedRange {
    fn used_slice(&self) -> wgpu::BufferSlice<'_>;
}

#[cfg(feature = "wgpu-backend")]
impl UsedRange for wgpu::Buffer {
    fn used_slice(&self) -> wgpu::BufferSlice<'_> {
        match asked_size(self) {
            Some(size) => self.slice(..size),
            None => self.slice(..),
        }
    }
}

/// The asked size of a buffer handed out larger than asked this frame; None:
/// the whole buffer.
#[cfg(feature = "wgpu-backend")]
fn asked_size(buf: &wgpu::Buffer) -> Option<u64> {
    #[cfg(target_arch = "wasm32")]
    return POOL.with(|p| p.borrow().larger.iter().find(|(b, _)| b == buf).map(|&(_, size)| size));
    #[cfg(not(target_arch = "wasm32"))]
    {
        let _ = buf;
        None
    }
}

/// Start of a frame (wasm; no-op elsewhere): the roles' small buffers are handed out from the first again, and the zeroing of
/// reused pooled buffers is queued (`flush_pending_clears`).
#[cfg(feature = "wgpu-backend")]
fn begin_frame() {
    #[cfg(target_arch = "wasm32")]
    POOL.with(|p| {
        let mut p = p.borrow_mut();
        p.filled_uses.clear();
        p.batching = true;
    });
}

/// Encode the queued clears at the head of `encoder` and stop batching.
#[cfg(feature = "wgpu-backend")]
fn flush_pending_clears(encoder: &mut wgpu::CommandEncoder) {
    #[cfg(target_arch = "wasm32")]
    POOL.with(|p| {
        let mut p = p.borrow_mut();
        for (b, size) in p.pending_clears.drain(..) {
            encoder.clear_buffer(&b, 0, size);
        }
        p.batching = false;
    });
    #[cfg(not(target_arch = "wasm32"))]
    let _ = encoder;
}

/// End of frame (wasm; see `TrackedCreate`): destroy the transient buffers and
/// the free ones whose role outgrew them; the rest and this frame's are the
/// pool. A frame that only skipped a stage (the film kept, the reduced preview)
/// leaves that stage's buffers alone: destroyed there and created again by the
/// next photo or turn, they were ~55 MB a time, which WebKit gives back only
/// after a garbage collection (`WgpuBackend::alloc_frame_as`).
#[cfg(all(feature = "wgpu-backend", target_arch = "wasm32"))]
fn release_frame_buffers() {
    POOL.with(|p| {
        let mut p = p.borrow_mut();
        let p = &mut *p;
        let outgrown = std::mem::take(&mut p.outgrown);
        let (dead, kept): (Vec<_>, Vec<_>) = p.free.drain(..).partition(|(_, r)| outgrown.contains(r));
        for b in p.transient.split_off(0).into_iter().chain(dead.into_iter().map(|(b, _)| b)) {
            p.unbind(&b);
            p.freed += b.size();
            b.destroy();
        }
        p.free = kept;
        p.free.append(&mut p.used);
        p.larger.clear();
    });
}

/// Readback left in flight by `run_film_chain` on wasm, where the GPU cannot
/// be waited on synchronously. Collected with `WgpuBackend::take_readback`.
#[cfg(all(feature = "wgpu-backend", target_arch = "wasm32"))]
struct PendingReadback {
    buffer: wgpu::Buffer,
    width: u32,
    height: u32,
    mapped: futures_channel::oneshot::Receiver<Result<(), wgpu::BufferAsyncError>>,
    /// True when the buffer holds packed 8-bit RGBA (see `set_output_pack`).
    packed: bool,
}

/// Films kept of each kind (`FilmCache`): the full preview's and the reduced one's (a slider dragged), so neither evicts the
/// other (a choice: two buffers of H*W*3 f32, ~36 MB for a 1500x2000 preview plus ~9 MB at half its side).
#[cfg(feature = "wgpu-backend")]
const FILM_SLOTS: usize = 2;

/// The films of the last preview renders (H*W*3 f32 density, keyed by `FilmChainParams::film_key` with the input pass, the
/// frame and the size), most recent first, at most FILM_SLOTS of each kind:
/// - `developed`: after the grain. A render whose input pass, frame and film are unchanged copies it instead of running
///   input .. grain (a scanner, lab or output control moved);
/// - `exposed`: before the grain. A render where only the grain changed copies it and runs the grain alone (a grain
///   control moved: the grain is ~1/3 of the film stage, profiled 2026-12-12).
/// Not pooled: they live across frames. Dropped when the preview's pixel count changes (`alloc_frame_as`).
#[cfg(feature = "wgpu-backend")]
#[derive(Default)]
struct FilmCache {
    developed: Vec<(u64, wgpu::Buffer)>,
    exposed: Vec<(u64, wgpu::Buffer)>,
}

#[cfg(feature = "wgpu-backend")]
impl FilmCache {
    /// The film kept under `key` at `bytes`, made the most recent.
    fn find(films: &mut Vec<(u64, wgpu::Buffer)>, key: u64, bytes: u64) -> Option<wgpu::Buffer> {
        let i = films.iter().position(|(k, b)| *k == key && b.size() == bytes)?;
        let e = films.remove(i);
        let buf = e.1.clone();
        films.insert(0, e);
        Some(buf)
    }

    /// The buffer to keep a film of `bytes` in under `key`: this size's slot (rewritten), else a new one; the least recent
    /// goes past FILM_SLOTS.
    fn slot(device: &wgpu::Device, films: &mut Vec<(u64, wgpu::Buffer)>, key: u64, bytes: u64) -> wgpu::Buffer {
        let buf = match films.iter().position(|(_, b)| b.size() == bytes) {
            Some(i) => films.remove(i).1,
            None => device.create_buffer(&wgpu::BufferDescriptor {
                label: Some("film_cache"),
                size: bytes,
                usage: wgpu::BufferUsages::COPY_SRC | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            }),
        };
        films.insert(0, (key, buf.clone()));
        while films.len() > FILM_SLOTS {
            if let Some((_, b)) = films.pop() {
                b.destroy();
            }
        }
        buf
    }

    fn clear(&mut self) {
        for (_, b) in self.developed.drain(..).chain(self.exposed.drain(..)) {
            b.destroy();
        }
    }
}

/// A frame texture's bytes (`WgpuBackend::alloc_frame_as`: one level, 4 or 8 bytes a pixel).
#[cfg(all(feature = "wgpu-backend", target_arch = "wasm32"))]
fn texture_bytes(t: &wgpu::Texture) -> u64 {
    t.width() as u64 * t.height() as u64 * pixel_bytes(t.format()) as u64
}

/// Free a frame texture (on the web dropping it does nothing, see `TrackedCreate`).
#[cfg(feature = "wgpu-backend")]
fn destroy_frame(t: wgpu::Texture) {
    #[cfg(target_arch = "wasm32")]
    POOL.with(|p| {
        let mut p = p.borrow_mut();
        p.freed += texture_bytes(&t);
        p.unbind_textures();
    });
    t.destroy();
}

/// Web front/back ends of the film chain, so a browser frame never crosses
/// the JS↔wasm boundary as floats:
/// - `frame`: the photo as an 8-bit sRGB-encoded texture, uploaded once;
/// - `input`: a caller-supplied WGSL pass that fills the chain input from
///   that texture (lens, display→scene, colour matrix), replacing the upload;
/// - `pack`: an 8-bit LUT; the chain output is packed to RGBA through it, by
///   PACK_WGSL or a caller-supplied shader with the same bindings (e.g. one
///   that also adds procedural grain), with caller params.
/// `input` and `pack` apply to the next `run_film_chain` only.
/// Photo slots of `WebIo`: PREVIEW a texture, FULL the full-resolution frame of the export and the zoomed tiles
/// (web/app.js), a `FullFrame`.
#[cfg(feature = "wgpu-backend")]
pub const FRAME_SLOTS: usize = 2;
#[cfg(feature = "wgpu-backend")]
const PREVIEW: usize = 0;

/// The full-resolution photo: its pixels in plain buffers, whole rows padded to `stride` bytes, of which a tile's input pass
/// samples a small texture, `WebIo::window`, that holds the part of the frame it reads (`encode_window`).
///
/// Until 6.12 it was a texture of the whole frame (80 MB of half floats at 10 MP), made and destroyed by every export. WebKit
/// keeps a destroyed texture for as long as a bind group that used it waits for the garbage collector (see `alloc_frame_as`);
/// these buffers are only ever copied from, no bind group holds them, so they should go when destroyed (inferred from the
/// bug's description, not measured on a device). The window is kept from one export to the next.
#[cfg(feature = "wgpu-backend")]
struct FullFrame {
    width: u32,
    height: u32,
    format: wgpu::TextureFormat,
    stride: u32,
    /// `chunk_rows` rows each (the last one: what is left).
    chunks: Vec<wgpu::Buffer>,
    chunk_rows: u32,
}

/// A chunk's size at most: under the 256 MB every WebGPU device allows a buffer (maxBufferSize's default). A 48 MP raw cropped
/// to a quarter is exported from all of its pixels, 390 MB.
#[cfg(feature = "wgpu-backend")]
const FULL_CHUNK_BYTES: u32 = 128 << 20;

#[cfg(feature = "wgpu-backend")]
impl FullFrame {
    fn new(device: &wgpu::Device, width: u32, height: u32, format: wgpu::TextureFormat) -> Self {
        // a buffer <-> texture copy takes rows aligned to 256 bytes
        let stride = (width * pixel_bytes(format)).next_multiple_of(wgpu::COPY_BYTES_PER_ROW_ALIGNMENT);
        let chunk_rows = (FULL_CHUNK_BYTES / stride).min(height);
        let chunks = (0..height.div_ceil(chunk_rows))
            .map(|i| {
                device.create_buffer(&wgpu::BufferDescriptor {
                    label: Some("full_frame"),
                    size: stride as u64 * chunk_rows.min(height - i * chunk_rows) as u64,
                    usage: wgpu::BufferUsages::COPY_SRC | wgpu::BufferUsages::COPY_DST,
                    mapped_at_creation: false,
                })
            })
            .collect();
        Self { width, height, format, stride, chunks, chunk_rows }
    }

    #[cfg(target_arch = "wasm32")]
    fn bytes(&self) -> u64 {
        self.stride as u64 * self.height as u64
    }

    fn destroy(self) {
        #[cfg(target_arch = "wasm32")]
        POOL.with(|p| p.borrow_mut().freed += self.bytes());
        self.chunks.iter().for_each(|b| b.destroy());
    }

    /// Rows y0.. until y1 by chunk: (chunk, its first row, y, rows).
    fn spans(&self, y0: u32, y1: u32) -> impl Iterator<Item = (&wgpu::Buffer, u32, u32, u32)> {
        let n = self.chunk_rows;
        self.chunks.iter().enumerate().filter_map(move |(i, b)| {
            let first = i as u32 * n;
            let (from, to) = (y0.max(first), y1.min(first + n));
            (from < to).then(|| (b, first, from, to - from))
        })
    }

    /// Write whole rows (tightly packed) from row `y0`.
    fn write_rows(&self, queue: &wgpu::Queue, bytes: &[u8], y0: u32) {
        let row = (self.width * pixel_bytes(self.format)) as usize;
        let rows = ((bytes.len() / row) as u32).min(self.height - y0);
        for (buf, first, y, n) in self.spans(y0, y0 + rows) {
            let part = &bytes[(y - y0) as usize * row..][..n as usize * row];
            let at = (y - first) as u64 * self.stride as u64;
            if row == self.stride as usize {
                queue.write_buffer(buf, at, part);
                continue;
            }
            let mut padded = vec![0u8; n as usize * self.stride as usize];
            for (dst, src) in padded.chunks_exact_mut(self.stride as usize).zip(part.chunks_exact(row)) {
                dst[..row].copy_from_slice(src);
            }
            queue.write_buffer(buf, at, &padded);
        }
    }

    /// Copy the frame's pixels from (x, y) on into `window`: as many as it holds, or as the frame has.
    fn encode_window(&self, encoder: &mut wgpu::CommandEncoder, window: &wgpu::Texture, x: u32, y: u32) {
        let width = window.width().min(self.width - x);
        for (buf, first, from, rows) in self.spans(y, self.height.min(y + window.height())) {
            encoder.copy_buffer_to_texture(
                wgpu::TexelCopyBufferInfo {
                    buffer: buf,
                    layout: wgpu::TexelCopyBufferLayout {
                        offset: (from - first) as u64 * self.stride as u64 + x as u64 * pixel_bytes(self.format) as u64,
                        bytes_per_row: Some(self.stride),
                        rows_per_image: Some(rows),
                    },
                },
                wgpu::TexelCopyTextureInfo { texture: window, mip_level: 0, origin: wgpu::Origin3d { x: 0, y: from - y, z: 0 }, aspect: wgpu::TextureAspect::All },
                wgpu::Extent3d { width, height: rows, depth_or_array_layers: 1 },
            );
        }
    }
}

/// Bytes a pixel of a frame's format (Rgba8UnormSrgb 4, Rgba16Float 8).
#[cfg(feature = "wgpu-backend")]
fn pixel_bytes(format: wgpu::TextureFormat) -> u32 {
    format.block_copy_size(None).unwrap_or(0)
}

#[cfg(feature = "wgpu-backend")]
#[derive(Default)]
struct WebIo {
    /// The photo: the app's preview and its full-resolution frame (zoomed tiles, export), both kept so a tile does not replace
    /// the preview's upload. The input pass samples the preview, or with `at` the full frame's window from that pixel on
    /// (`use_frame`, `use_full_window`).
    preview: Option<Sampled>,
    /// The preview's size in its texture, from the top left corner (`square_texture`).
    preview_size: (u32, u32),
    full: Option<FullFrame>,
    window: Option<Sampled>,
    at: Option<(u32, u32)>,
    input: Option<InputPass>,
    pack: Option<OutputPass>,
    /// The caller-supplied shaders' pipelines, by source, most recent first (`caller_pipeline`).
    input_pipes: Vec<(String, CachedPipelineRef)>,
    pack_pipes: Vec<(String, CachedPipelineRef)>,
    /// Linear clamp sampler of the input pass (stateless: made once).
    sampler: Option<wgpu::Sampler>,
    /// Bumped by every (re)allocation or upload of the preview: its content, for the film cache key.
    frame_gen: u64,
    film: FilmCache,
}

/// A frame's texture and the one view of it the input passes bind (a view of their own each made each its own bind group).
#[cfg(feature = "wgpu-backend")]
struct Sampled {
    texture: wgpu::Texture,
    view: wgpu::TextureView,
}

#[cfg(feature = "wgpu-backend")]
struct OutputPass {
    wgsl: Option<String>,
    params: Vec<f32>,
}

#[cfg(feature = "wgpu-backend")]
struct InputPass {
    wgsl: String,
    uniform: Vec<f32>,
    gain_lut: Vec<f32>,
}

/// The shaders of the app's render (film scanned through a LUT, with halation, diffusion, DIR couplers and grain), for `warm_up`. One
/// missing here is compiled at its first use, as all were.
#[cfg(feature = "wgpu-backend")]
const APP_CHAIN: [&str; 14] = [
    include_str!("../../spektrafilm-shaders/wgsl/hanatos2025_rgb_to_raw.wgsl"),
    include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_h.wgsl"),
    include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_v.wgsl"),
    include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_v_add.wgsl"),
    include_str!("../../spektrafilm-shaders/wgsl/scatter_mix_v.wgsl"),
    include_str!("../../spektrafilm-shaders/wgsl/halation_threshold.wgsl"),
    include_str!("../../spektrafilm-shaders/wgsl/downsample_area.wgsl"),
    include_str!("../../spektrafilm-shaders/wgsl/upsample_bilinear.wgsl"),
    include_str!("../../spektrafilm-shaders/wgsl/log10_inplace.wgsl"),
    include_str!("../../spektrafilm-shaders/wgsl/density_curve_interp.wgsl"),
    include_str!("../../spektrafilm-shaders/wgsl/dir_matmul.wgsl"),
    include_str!("../../spektrafilm-shaders/wgsl/add_scaled.wgsl"),
    include_str!("../../spektrafilm-shaders/wgsl/grain_hash.wgsl"),
    include_str!("../../spektrafilm-shaders/wgsl/scan_lut.wgsl"),
];

/// The bindings a chain shader declares, in order (one line each, numbered from 0): the layout its call sites state.
#[cfg(feature = "wgpu-backend")]
fn declared_bindings(wgsl: &str) -> Vec<wgpu::BufferBindingType> {
    wgsl.lines()
        .filter(|l| l.starts_with("@group(0) @binding("))
        .map(|l| match l {
            l if l.contains("var<uniform>") => wgpu::BufferBindingType::Uniform,
            l => wgpu::BufferBindingType::Storage { read_only: !l.contains("read_write") },
        })
        .collect()
}

/// Caller-supplied shaders kept compiled (`WebIo::input_pipes` / `pack_pipes`): the app switches between a few (app.js
/// INPUT_SHADERS: plain, v3, Hyper Tone; the output passes), e.g. Hyper Tone on and off, or UI 2's default render (Hyper Tone
/// off) between two renders with it; one slot recompiled the big input shader at each switch (hundreds of ms on a phone).
#[cfg(feature = "wgpu-backend")]
const CALLER_PIPES: usize = 4;

/// The pipeline of `wgsl` from `cache` (made the most recent), compiled on a miss; the least recent goes past CALLER_PIPES.
#[cfg(feature = "wgpu-backend")]
fn caller_pipeline(device: &wgpu::Device, cache: &mut Vec<(String, CachedPipelineRef)>, wgsl: &str, label: &str) -> CachedPipelineRef {
    let e = match cache.iter().position(|(src, _)| src == wgsl) {
        Some(i) => cache.remove(i),
        None => {
            let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
                label: Some(label),
                source: wgpu::ShaderSource::Wgsl(Cow::Owned(wgsl.to_owned())),
            });
            let pipe = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                label: Some(label),
                layout: None,
                module: &module,
                entry_point: Some("main"),
                compilation_options: Default::default(),
                cache: None,
            });
            (wgsl.to_owned(), CachedPipelineRef { layout: pipe.get_bind_group_layout(0), pipeline: pipe })
        }
    };
    let pipe = e.1.clone();
    cache.insert(0, e);
    cache.truncate(CALLER_PIPES);
    pipe
}

/// Chain output (interleaved RGB f32, display-encoded) → RGBA8, each channel
/// round(clamp(v) * 255), alpha 255. Bindings (shared with caller-supplied
/// output shaders): 0 src, 2 dst, 3 params (1: none; it was a 4096-entry
/// pack LUT, always the identity, that quantised once more), where
/// params[0] = pixel count, params[1] = invocations per dispatch row
/// (pixel index = id.x + id.y * params[1]), params[4..] = caller params.
#[cfg(feature = "wgpu-backend")]
const PACK_WGSL: &str = r#"
@group(0) @binding(0) var<storage, read> src: array<f32>;
@group(0) @binding(2) var<storage, read_write> dst: array<u32>;
@group(0) @binding(3) var<storage, read> P: array<f32>;
fn q(v: f32) -> u32 { return u32(round(clamp(v, 0.0, 1.0) * 255.0)); }
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let i = id.x + id.y * u32(P[1]);
  if (i >= u32(P[0])) { return; }
  dst[i] = q(src[3u * i]) | (q(src[3u * i + 1u]) << 8u) | (q(src[3u * i + 2u]) << 16u) | 0xff000000u;
}
"#;

/// Borrow a `&[Scalar]` as `&[f32]` for GPU upload.
/// Zero-copy in f32 mode; allocates a converted Vec in f64 mode.
#[cfg(all(feature = "wgpu-backend", not(feature = "precision-f64")))]
#[inline]
fn scalars_to_f32(v: &[spektrafilm_math::precision::Scalar]) -> std::borrow::Cow<'_, [f32]> {
    std::borrow::Cow::Borrowed(v)
}

/// FIR Gaussian-blur half-width `ceil(3σ)`, hard-capped so a pathological σ
/// can never build a multi-thousand-tap kernel that hangs the GPU (a
/// monster kernel froze the display once). Callers that need a blur wider
/// than this must downsample first (the diffusion filter does). 256 → at
/// most a 513-tap separable kernel; well above any legitimate σ here
/// (halation tops out at tens of pixels).
const MAX_BLUR_RADIUS: u32 = 256;

#[inline]
fn fir_blur_radius(sigma: f32) -> u32 {
    ((3.0_f32 * sigma).ceil() as u32).min(MAX_BLUR_RADIUS)
}

/// Below this σ (px) a Gaussian blur leaves the image as it is, and its passes are skipped: the 3-tap kernel's side taps weigh
/// exp(-1/(2σ²)) < 1/510, under half an 8-bit step on a full-scale edge (σ = 1/sqrt(2 ln 510); derived, not measured). At the
/// reduced preview the DIR core (0.2 px) is under it.
const IDENTITY_BLUR_SIGMA: f32 = 0.283;

#[inline]
fn blur_is_identity(sigma: f32) -> bool {
    sigma < IDENTITY_BLUR_SIGMA
}

/// A smooth field (halation bounces, DIR tail) is blurred on a copy shrunk by a power of two, as long as its narrowest
/// Gaussian stays at least this wide there (px of the shrunk copy): wide enough that the bilinear upsample back hides the
/// grid (a choice, not measured; at 1.5 px the kernel still spans 9 taps). At the 2000 px preview the halation bounces
/// (σ 3.7-6.4 px) shrink 2x and the DIR tail (σ 11.4 px) 4x: 24 % and 15 % of the frame's GPU time at full size, 6.7x less
/// at half size (profiled 2026-12-12 on SwiftShader, the reduced preview).
const SMOOTH_MIN_SIGMA: f32 = 1.5;
/// The largest shrink. Export tiles start on multiples of 128 px (app.js EXPORT_TILE / EXPORT_PAD), so any power of two up
/// to 128 keeps the shrunk grid of every tile aligned; 8 covers the DIR tail at a 12 MP export (σ ~24 px).
const SMOOTH_MAX_FACTOR: u32 = 8;

/// The shrink of a smooth field whose narrowest Gaussian is `sigma_min` px (SMOOTH_MIN_SIGMA, SMOOTH_MAX_FACTOR); 1: none.
fn smooth_factor(sigma_min: f32) -> u32 {
    let mut f = 1;
    while f < SMOOTH_MAX_FACTOR && sigma_min / (2 * f) as f32 >= SMOOTH_MIN_SIGMA {
        f *= 2;
    }
    f
}

/// The σ (px of the copy shrunk `f` times) that gives a blur of `sigma` px at full size once the area downsample (a box of
/// f px: variance (f²-1)/12) and the bilinear upsample (a tent of half-width f: variance f²/6) have added their own spread:
/// variances add, so the copy's blur keeps σ² - (3f²-1)/12.
fn shrunk_sigma(sigma: f32, f: u32) -> f32 {
    if f == 1 {
        return sigma;
    }
    let f = f as f32;
    (sigma * sigma - (3.0 * f * f - 1.0) / 12.0).max(0.0).sqrt() / f
}

#[cfg(all(feature = "wgpu-backend", feature = "precision-f64"))]
#[inline]
fn scalars_to_f32(v: &[spektrafilm_math::precision::Scalar]) -> std::borrow::Cow<'static, [f32]> {
    std::borrow::Cow::Owned(v.iter().map(|&s| s as f32).collect())
}

/// Convert a `Vec<f32>` from GPU readback into `Vec<Scalar>`.
/// Zero-copy (identity) in f32 mode; allocates in f64 mode.
#[cfg(all(feature = "wgpu-backend", not(feature = "precision-f64")))]
#[inline]
fn f32_to_scalars(v: Vec<f32>) -> Vec<spektrafilm_math::precision::Scalar> {
    v
}

/// Sanitize NaN values in spectral inputs before GPU upload.
///
/// **Why this exists**: profile JSON has NaN values for `channel_density` /
/// `base_density` at UV/IR wavelengths where the dye/base density isn't
/// measured. Python's `density_to_light` zeros NaN values out (correctly
/// excluding those wavelengths from the einsum). WGSL on Metal compiles with
/// fast-math semantics and optimizes away `x != x` NaN checks, so we cannot
/// rely on in-shader NaN handling. We sanitize CPU-side instead:
///
/// - `channel_density` NaN → 0
/// - `base_density` NaN OR any of its row in channel_density is NaN → +1000
///   (so `pow(10, -1000) ≈ 0` zeros the whole wavelength's contribution)
///
/// This preserves Python's wavelength-skipping semantics exactly.
#[cfg(feature = "wgpu-backend")]
fn sanitize_spectral_inputs(
    channel_density: &[[f64; 3]],
    base_density: &[f64],
    n_wl: usize,
) -> (Vec<f32>, Vec<f32>) {
    let mut cd = Vec::with_capacity(n_wl * 3);
    let mut bd = Vec::with_capacity(n_wl);
    for wl in 0..n_wl {
        let r = channel_density[wl][0];
        let g = channel_density[wl][1];
        let b = channel_density[wl][2];
        let base = if wl < base_density.len() {
            base_density[wl]
        } else {
            f64::NAN
        };
        let row_has_nan = r.is_nan() || g.is_nan() || b.is_nan() || base.is_nan();
        cd.push(if r.is_nan() { 0.0 } else { r as f32 });
        cd.push(if g.is_nan() { 0.0 } else { g as f32 });
        cd.push(if b.is_nan() { 0.0 } else { b as f32 });
        bd.push(if row_has_nan { 1000.0 } else { base as f32 });
    }
    (cd, bd)
}

#[cfg(all(feature = "wgpu-backend", feature = "precision-f64"))]
#[inline]
fn f32_to_scalars(v: Vec<f32>) -> Vec<spektrafilm_math::precision::Scalar> {
    v.into_iter().map(|x| x as f64).collect()
}

#[cfg(feature = "wgpu-backend")]
pub struct WgpuBackend {
    /// Adapter and the limits the engine depends on, for the log.
    info: String,
    device: wgpu::Device,
    queue: wgpu::Queue,
    /// Cache compiled compute pipelines keyed by shader source pointer.
    /// `&'static str` is fine because all our shader sources come from `include_str!`.
    pipeline_cache: std::sync::Mutex<HashMap<usize, CachedPipeline>>,
    #[cfg(target_arch = "wasm32")]
    pending_readback: std::sync::Mutex<Option<PendingReadback>>,
    io: std::sync::Mutex<WebIo>,
    /// Read-only tables that rarely change between frames (spectral data,
    /// curves, LUTs), kept on the GPU while their contents are unchanged.
    static_bufs: std::sync::Mutex<HashMap<&'static str, StaticBuf>>,
}

#[cfg(feature = "wgpu-backend")]
struct StaticBuf {
    bytes: Vec<u8>,
    buf: wgpu::Buffer,
}

#[cfg(feature = "wgpu-backend")]
struct CachedPipeline {
    bind_group_layout: wgpu::BindGroupLayout,
    pipeline: wgpu::ComputePipeline,
}

#[cfg(feature = "wgpu-backend")]
impl WgpuBackend {
    #[cfg(not(target_arch = "wasm32"))]
    pub fn new() -> Option<Self> {
        pollster::block_on(Self::new_async())
    }

    pub async fn new_async() -> Option<Self> {
        let instance = wgpu::Instance::new(&wgpu::InstanceDescriptor {
            backends: wgpu::Backends::PRIMARY,
            ..Default::default()
        });

        let adapter = instance
            .request_adapter(&wgpu::RequestAdapterOptions {
                power_preference: wgpu::PowerPreference::HighPerformance,
                compatible_surface: None,
                force_fallback_adapter: false,
            })
            .await?;

        // The default `Limits` cap storage buffer bindings at 128 MB,
        // which a 6-channel ≥ 14 MP image exceeds (image_bytes =
        // width × height × 3 × 4). Bump every relevant limit up to the
        // adapter's hardware ceiling so we can render arbitrary
        // megapixel counts (within RAM).
        let adapter_info = adapter.get_info();
        let adapter_limits = adapter.limits();
        let mut limits = wgpu::Limits::default();
        limits.max_storage_buffer_binding_size = adapter_limits.max_storage_buffer_binding_size;
        limits.max_buffer_size = adapter_limits.max_buffer_size;
        limits.max_compute_workgroups_per_dimension =
            adapter_limits.max_compute_workgroups_per_dimension;
        limits.max_bind_groups = adapter_limits.max_bind_groups.max(limits.max_bind_groups);
        limits.max_texture_dimension_2d = adapter_limits.max_texture_dimension_2d;
        // MAPPABLE_PRIMARY_BUFFERS lets the input/output STORAGE buffers also
        // be MAP_WRITE / MAP_READ, so they map directly for a zero-copy
        // upload/readback. On unified-memory GPUs this skips the slow
        // Private↔Shared staging blits (~0.5 GB/s) that otherwise dominate the
        // per-frame cost. No-op (falls back to the blit path) if unsupported.
        let opt_feats = if adapter_info.device_type == wgpu::DeviceType::IntegratedGpu {
            wgpu::Features::MAPPABLE_PRIMARY_BUFFERS & adapter.features()
        } else {
            wgpu::Features::empty()
        };
        let (device, queue) = adapter
            .request_device(
                &wgpu::DeviceDescriptor {
                    label: Some("spektrafilm"),
                    required_features: opt_feats,
                    required_limits: limits,
                    memory_hints: wgpu::MemoryHints::Performance,
                },
                None,
            )
            .await
            .ok()?;

        tracing::info!(
            adapter = adapter_info.name,
            backend = ?adapter_info.backend,
            "wgpu backend initialized"
        );
        let l = device.limits();
        // the limits the device got (a browser hides the adapter's name from wgpu: app.js logs navigator.gpu's adapter info)
        let info = format!(
            "{:?} · storage binding {} MB · buffer {} MB · invocations/wg {} · wg storage {} KB · features {:?}",
            adapter_info.backend,
            l.max_storage_buffer_binding_size >> 20, l.max_buffer_size >> 20,
            l.max_compute_invocations_per_workgroup, l.max_compute_workgroup_storage_size >> 10, device.features()
        );

        #[cfg(target_arch = "wasm32")]
        POOL.with(|p| p.borrow_mut().queue = Some(queue.clone()));
        Some(Self {
            info,
            device,
            queue,
            pipeline_cache: std::sync::Mutex::new(HashMap::new()),
            #[cfg(target_arch = "wasm32")]
            pending_readback: std::sync::Mutex::new(None),
            io: std::sync::Mutex::new(WebIo::default()),
            static_bufs: std::sync::Mutex::new(HashMap::new()),
        })
    }

    /// Adapter and limits (see `info`).
    pub fn info(&self) -> &str {
        &self.info
    }

    /// For the app's log: the bytes of the buffers and textures held (the small per-frame ones left out), and of the frame ones
    /// destroyed since the start, which a browser may not have given back yet (`alloc_frame_as`).
    #[cfg(target_arch = "wasm32")]
    pub fn memory(&self) -> (u64, u64) {
        let io = self.io.lock().unwrap();
        let textures: u64 = [&io.preview, &io.window].into_iter().flatten().map(|t| texture_bytes(&t.texture)).sum::<u64>() + io.full.as_ref().map_or(0, FullFrame::bytes);
        let films: u64 = io.film.developed.iter().chain(&io.film.exposed).map(|(_, b)| b.size()).sum();
        let statics: u64 = self.static_bufs.lock().unwrap().values().map(|e| e.buf.size()).sum();
        POOL.with(|p| {
            let p = p.borrow();
            let pooled: u64 = p.free.iter().chain(&p.used).map(|(b, _)| b.size()).sum::<u64>() + p.filled.values().map(|e| e.buf.size()).sum::<u64>();
            (textures + films + statics + pooled, p.freed)
        })
    }

    /// Storage buffer holding `bytes`, reused from an earlier frame when the
    /// contents under `label` are byte-identical (exact comparison), rewritten
    /// when they changed and fit (the scanner's LUT, 1.4 MB, changes with every
    /// photo, turn and scanner slider; the input pass's table is 1 MB with
    /// Hyper Tone, a few KB without: a new buffer each time was one more for
    /// WebKit to hold on to, `alloc_preview`). One content per label a frame.
    fn static_storage(&self, label: &'static str, bytes: &[u8]) -> wgpu::Buffer {
        self.static_storage_by(label, bytes.len(), |old| old == bytes, || bytes.to_vec())
    }

    /// As `static_storage` for `data` narrowed to f32 (`v as f32`), without
    /// materialising the f32 copy when nothing changed.
    fn static_storage_f64(&self, label: &'static str, data: &[f64]) -> wgpu::Buffer {
        self.static_storage_by(
            label,
            data.len() * 4,
            |old| data.iter().zip(old.chunks_exact(4)).all(|(v, c)| (*v as f32).to_ne_bytes() == c),
            || data.iter().flat_map(|&v| (v as f32).to_ne_bytes()).collect(),
        )
    }

    fn static_storage_by(
        &self,
        label: &'static str,
        len: usize,
        same: impl FnOnce(&[u8]) -> bool,
        make: impl FnOnce() -> Vec<u8>,
    ) -> wgpu::Buffer {
        use wgpu::util::DeviceExt;
        let mut cache = self.static_bufs.lock().unwrap();
        if let Some(e) = cache.get_mut(label).filter(|e| e.buf.size() >= len as u64) {
            if e.bytes.len() != len || !same(&e.bytes) {
                e.bytes = make();
                self.queue.write_buffer(&e.buf, 0, &e.bytes);
            }
            return e.buf.clone();
        }
        let bytes = make();
        let buf = self.device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some(label),
            contents: &bytes,
            usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
        });
        if let Some(old) = cache.insert(label, StaticBuf { bytes, buf: buf.clone() }) {
            // Buffer drop is a no-op on WebGPU: free the replaced one explicitly.
            #[cfg(target_arch = "wasm32")]
            {
                POOL.with(|p| p.borrow_mut().unbind(&old.buf));
                old.buf.destroy();
            }
            #[cfg(not(target_arch = "wasm32"))]
            drop(old);
        }
        buf
    }

    /// New width × height frame in `slot`, filled by `set_frame_rows`: 8-bit RGBA, sRGB-encoded (Display P3
    /// shares the curve), decoded to linear by the sampler.
    pub fn alloc_frame(&self, slot: usize, width: u32, height: u32) {
        self.alloc_frame_as(slot, width, height, wgpu::TextureFormat::Rgba8UnormSrgb);
    }

    /// As `alloc_frame`, half-float linear RGBA (a scene-linear raw frame, values
    /// above 1 kept), filled by `set_frame_rows_f16`; the sampler reads it as is.
    pub fn alloc_frame_f16(&self, slot: usize, width: u32, height: u32) {
        self.alloc_frame_as(slot, width, height, wgpu::TextureFormat::Rgba16Float);
    }

    fn alloc_frame_as(&self, slot: usize, width: u32, height: u32, format: wgpu::TextureFormat) {
        let mut io = self.io.lock().unwrap();
        if slot == PREVIEW {
            return self.alloc_preview(&mut io, width, height, format);
        }
        if let Some(f) = io.full.take() {
            f.destroy();
        }
        io.full = Some(FullFrame::new(&self.device, width, height, format));
    }

    /// The preview's texture is kept from photo to photo and turn to turn: WebKit keeps a destroyed texture's memory for as long
    /// as a bind group that used it waits for the JS garbage collector (WebKit bug 326687, fixed in its sources in October
    /// 2026), and WebGPU cannot free a bind group. A new texture per photo and per turn left ~23 MB behind each time (a
    /// 2000x1500 half-float frame; the user's iPhone log 2026-12: tab killed at the second turn). It is not zeroed: the app
    /// uploads the whole preview before rendering.
    fn alloc_preview(&self, io: &mut WebIo, width: u32, height: u32, format: wgpu::TextureFormat) {
        io.frame_gen += 1;
        // The films of the old frame are useless (their key holds `frame_gen`), but at the same pixel count the next
        // render rewrites their buffers (`FilmCache::slot`), ~69 MB not destroyed and created again on a turn.
        if io.preview_size.0 * io.preview_size.1 != width * height {
            io.film.clear();
        }
        io.preview_size = (width, height);
        self.square_texture(&mut io.preview, "frame", width.max(height), format);
    }

    /// The square texture `slot` with room for `long` px a side: the one there, or a new one when it is too small or of another
    /// format. Its side is a power of two, so one texture takes a frame in both orientations (it was one per orientation until
    /// 6.12) and the input shader's division by the side is exact in f32: a photo's pixel lands on the same sampling position
    /// whatever texture holds it (web/lib/lens-gpu.js `at`). With sides of any size up to 0.07 % of an export's values changed
    /// (the grain amplifies the last bit).
    fn square_texture(&self, slot: &mut Option<Sampled>, label: &str, long: u32, format: wgpu::TextureFormat) {
        if slot.as_ref().is_some_and(|t| t.texture.width() >= long && t.texture.format() == format) {
            return;
        }
        if let Some(t) = slot.take() {
            destroy_frame(t.texture);
        }
        let side = long.next_power_of_two();
        let texture = self.frame_texture(label, side, side, format);
        let view = texture.create_view(&Default::default());
        *slot = Some(Sampled { texture, view });
    }

    fn frame_texture(&self, label: &str, width: u32, height: u32, format: wgpu::TextureFormat) -> wgpu::Texture {
        self.device.create_texture(&wgpu::TextureDescriptor {
            label: Some(label),
            size: wgpu::Extent3d { width, height, depth_or_array_layers: 1 },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        })
    }

    /// Free `slot`'s frame (the full one when it is no longer shown; its window stays for the next).
    pub fn free_frame(&self, slot: usize) {
        let mut io = self.io.lock().unwrap();
        if slot == PREVIEW {
            io.frame_gen += 1;
            if let Some(t) = io.preview.take() {
                destroy_frame(t.texture);
            }
        } else if let Some(f) = io.full.take() {
            f.destroy();
        }
    }

    /// Give the kept films up (~72 MB for a 2000 px preview): before an export's full decode, the most a page ever holds; the next
    /// preview render that needs one develops it again. Copied only, never in a bind group: `destroy` frees them at once.
    pub fn drop_films(&self) {
        self.io.lock().unwrap().film.clear();
    }

    /// The next input passes sample the preview.
    pub fn use_frame(&self) {
        self.io.lock().unwrap().at = None;
    }

    /// The next input passes sample the part of the full frame from (x, y) on, `side` px a side (less at the frame's end), as a
    /// texture of that. False (and nothing changed) when there is no full frame or (x, y) is not in it.
    pub fn use_full_window(&self, x: u32, y: u32, side: u32) -> bool {
        let mut io = self.io.lock().unwrap();
        let io = &mut *io;
        let Some(f) = io.full.as_ref().filter(|f| x < f.width && y < f.height) else {
            return false;
        };
        self.square_texture(&mut io.window, "full_window", side, f.format);
        io.at = Some((x, y));
        true
    }

    /// Write whole rows of `slot`'s frame from row `y0` on (as many as `rgba`
    /// holds): uploading in strips keeps a big frame out of the wasm heap.
    pub fn set_frame_rows(&self, slot: usize, rgba: &[u8], y0: u32) {
        self.write_frame_rows(slot, rgba, 4, y0);
    }

    /// Rows of a half-float frame (`alloc_frame_f16`): 4 × f16 bits per pixel.
    pub fn set_frame_rows_f16(&self, slot: usize, rgba: &[u16], y0: u32) {
        self.write_frame_rows(slot, bytemuck::cast_slice(rgba), 8, y0);
    }

    fn write_frame_rows(&self, slot: usize, bytes: &[u8], px_bytes: u32, y0: u32) {
        let mut io = self.io.lock().unwrap();
        // No frame: the slot was freed while a decode still streamed into it (the app stops that decode); nothing to write.
        if slot != PREVIEW {
            let Some(f) = io.full.as_ref() else { return };
            f.write_rows(&self.queue, bytes, y0);
        } else {
            io.frame_gen += 1;
            let width = io.preview_size.0;
            let Some(tex) = io.preview.as_ref() else { return };
            let rows = (bytes.len() / (width * px_bytes) as usize) as u32;
            if rows == 0 {
                return;
            }
            self.queue.write_texture(
                wgpu::TexelCopyTextureInfo { texture: &tex.texture, mip_level: 0, origin: wgpu::Origin3d { x: 0, y: y0, z: 0 }, aspect: wgpu::TextureAspect::All },
                &bytes[..(rows * width * px_bytes) as usize],
                wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(width * px_bytes), rows_per_image: Some(rows) },
                wgpu::Extent3d { width, height: rows, depth_or_array_layers: 1 },
            );
        }
        // Flush per strip: several queued writes to the same texture lost strip 0 on some drivers.
        self.queue.submit(std::iter::empty());
    }

    /// Fill the next chain input on the GPU with `wgsl` (entry `main`,
    /// workgroup 16×16 over the region): binding 0 the frame texture, 1 a
    /// linear clamp sampler, 2 `uniform` (its fields 14/15 are the region
    /// width/height), 3 the chain input (RGB f32), 4 `gain_lut` (storage, read).
    pub fn set_input_pass(&self, wgsl: &str, uniform: Vec<f32>, gain_lut: Vec<f32>) {
        self.io.lock().unwrap().input = Some(InputPass { wgsl: wgsl.to_owned(), uniform, gain_lut });
    }

    /// Pack the next chain output to RGBA8; read it with `take_readback_packed`.
    /// With `wgsl`, that shader replaces PACK_WGSL (same bindings, see there)
    /// and gets `params` from params[4] on.
    pub fn set_output_pack(&self, wgsl: Option<&str>, params: Vec<f32>) {
        self.io.lock().unwrap().pack = Some(OutputPass {
            wgsl: wgsl.map(str::to_owned),
            params,
        });
    }

    /// Drop pending `set_input_pass` / `set_output_pack` requests (the run they
    /// were meant for did not happen).
    pub fn cancel_io(&self) {
        let mut io = self.io.lock().unwrap();
        io.input = None;
        io.pack = None;
    }

    /// Ask for every pipeline of a render with these input and output shaders. The browser compiles them in its GPU process: this returns
    /// at once, and the first render does not wait for them.
    pub fn warm_up(&self, input: &str, output: &str) {
        let mut io = self.io.lock().unwrap();
        caller_pipeline(&self.device, &mut io.input_pipes, input, "input_pass");
        caller_pipeline(&self.device, &mut io.pack_pipes, output, "pack_rgba8");
        for wgsl in APP_CHAIN {
            self.cached_pipeline(wgsl, &declared_bindings(wgsl));
        }
        // An empty submit sends the requests off: Chromium kept them queued until the next render, which then paid for the compiling
        // (the first scanner switch after a warm-up at rest 1.3 s instead of 0.2, SwiftShader).
        self.queue.submit(std::iter::empty());
    }

    fn encode_input_pass(&self, encoder: &mut wgpu::CommandEncoder, req: &InputPass, out: &wgpu::Buffer, w: u32, h: u32) {
        let mut io = self.io.lock().unwrap();
        let pipe = caller_pipeline(&self.device, &mut io.input_pipes, &req.wgsl, "input_pass");
        if io.sampler.is_none() {
            io.sampler = Some(self.device.create_sampler(&wgpu::SamplerDescriptor {
                mag_filter: wgpu::FilterMode::Linear,
                min_filter: wgpu::FilterMode::Linear,
                ..Default::default()
            }));
        }
        let sampler = io.sampler.as_ref().unwrap();
        let frame = match (io.at, io.full.as_ref()) {
            (None, _) => io.preview.as_ref(),
            (Some((x, y)), Some(full)) => io.window.as_ref().inspect(|t| full.encode_window(encoder, &t.texture, x, y)),
            (Some(_), None) => None,
        }
        .expect("alloc_frame before an input pass");
        let uni = self.device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
            label: Some("input_uniform"),
            contents: bytemuck::cast_slice(&req.uniform),
            usage: wgpu::BufferUsages::UNIFORM,
        });
        let gain_lut = self.static_storage("input_gain_lut", bytemuck::cast_slice(&req.gain_lut));
        let bg = self.device.create_bind_group_t(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &pipe.layout,
            entries: &[
                wgpu::BindGroupEntry { binding: 0, resource: wgpu::BindingResource::TextureView(&frame.view) },
                wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::Sampler(sampler) },
                wgpu::BindGroupEntry { binding: 2, resource: uni.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 3, resource: out.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 4, resource: gain_lut.as_entire_binding() },
            ],
        });
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipe.pipeline);
        pass.set_bind_group(0, &bg, &[]);
        pass.dispatch_workgroups(w.div_ceil(16), h.div_ceil(16), 1);
    }

    /// The size of the chain's full-frame buffers for a width × height render (H*W*3 f32), at least what a smooth field keeps in
    /// one of them: two copies of the frame shrunk 2x (`build_smooth_field`), more than the frame itself only for a frame a few
    /// pixels wide.
    fn chain_buf_bytes(&self, width: u32, height: u32) -> u64 {
        let half = width.div_ceil(2) as u64 * height.div_ceil(2) as u64 * 12;
        (width as u64 * height as u64 * 12).max(self.binding_offset(half) + half)
    }

    /// `bytes` rounded up to an offset a storage binding may start at.
    fn binding_offset(&self, bytes: u64) -> u64 {
        bytes.next_multiple_of(self.device.limits().min_storage_buffer_offset_alignment as u64)
    }

    /// Encode the RGBA8 pack of `src` (n pixels) into the first n words of `dst`.
    fn encode_pack_pass(&self, encoder: &mut wgpu::CommandEncoder, req: &OutputPass, src: &wgpu::Buffer, dst: &wgpu::Buffer, n: u32) {
        let mut io = self.io.lock().unwrap();
        let wgsl = req.wgsl.as_deref().unwrap_or(PACK_WGSL);
        let pipe = caller_pipeline(&self.device, &mut io.pack_pipes, wgsl, "pack_rgba8");
        let groups = n.div_ceil(256);
        let gx = groups.min(65535);
        let gy = groups.div_ceil(gx);
        let mut params = vec![n as f32, (gx * 256) as f32, 0.0, 0.0];
        params.extend_from_slice(&req.params);
        let dims = self.device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
            label: Some("pack_params"),
            contents: bytemuck::cast_slice(&params),
            usage: wgpu::BufferUsages::STORAGE,
        });
        let bg = self.device.create_bind_group_t(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &pipe.layout,
            entries: &[
                wgpu::BindGroupEntry { binding: 0, resource: src.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 2, resource: dst.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 3, resource: dims.as_entire_binding() },
            ],
        });
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipe.pipeline);
        pass.set_bind_group(0, &bg, &[]);
        pass.dispatch_workgroups(gx, gy, 1);
    }

    /// Await a packed (`set_output_pack`) readback and hand `out` the mapped
    /// buffer, to copy from before it is unmapped. `get_mapped_range` copies
    /// into the wasm heap (which never shrinks), so `out` should take it in
    /// strips (`buffer.slice(a..b)`, offsets multiple of 8, views dropped
    /// before returning) rather than the whole frame at once.
    #[cfg(target_arch = "wasm32")]
    pub async fn take_readback_packed<F: FnOnce(&wgpu::Buffer)>(&self, out: F) -> Option<()> {
        let pending = self.pending_readback.lock().unwrap().take()?;
        if !pending.packed {
            return None;
        }
        if !matches!(pending.mapped.await, Ok(Ok(()))) {
            release_frame_buffers();
            return None;
        }
        out(&pending.buffer);
        pending.buffer.unmap();
        release_frame_buffers();
        Some(())
    }

    /// Await the readback left in flight by the last `run_film_chain` (wasm only).
    #[cfg(target_arch = "wasm32")]
    pub async fn take_readback(&self) -> Option<ImageBuf> {
        let pending = self.pending_readback.lock().unwrap().take()?;
        if pending.packed {
            return None;
        }
        if !matches!(pending.mapped.await, Ok(Ok(()))) {
            release_frame_buffers();
            return None;
        }
        let slice = pending.buffer.used_slice();
        let out: Vec<f32> = bytemuck::cast_slice(&slice.get_mapped_range()).to_vec();
        pending.buffer.unmap();
        release_frame_buffers();
        Some(ImageBuf::from_data(pending.width, pending.height, out))
    }

    /// Get or compile + cache a pipeline keyed by shader source pointer.
    /// All shader sources come from `include_str!` so the pointer is stable.
    fn get_or_compile_pipeline<F>(
        &self,
        shader_source: &'static str,
        layout_entries_fn: F,
    ) -> std::sync::MutexGuard<'_, HashMap<usize, CachedPipeline>>
    where
        F: FnOnce() -> Vec<wgpu::BindGroupLayoutEntry>,
    {
        let key = shader_source.as_ptr() as usize;
        let mut cache = self.pipeline_cache.lock().unwrap();
        if !cache.contains_key(&key) {
            let shader = self
                .device
                .create_shader_module(wgpu::ShaderModuleDescriptor {
                    label: Some("compute_shader"),
                    source: wgpu::ShaderSource::Wgsl(shader_source.into()),
                });
            let entries = layout_entries_fn();
            let bind_group_layout =
                self.device
                    .create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
                        label: Some("compute_layout"),
                        entries: &entries,
                    });
            let pipeline_layout =
                self.device
                    .create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                        label: Some("compute_pipeline_layout"),
                        bind_group_layouts: &[&bind_group_layout],
                        push_constant_ranges: &[],
                    });
            let pipeline = self
                .device
                .create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                    label: Some("compute_pipeline"),
                    layout: Some(&pipeline_layout),
                    module: &shader,
                    entry_point: Some("main"),
                    compilation_options: Default::default(),
                    cache: None,
                });
            cache.insert(
                key,
                CachedPipeline {
                    bind_group_layout,
                    pipeline,
                },
            );
        }
        cache
    }

    /// Generic GPU compute dispatch helper.
    ///
    /// `shader_source` must be a `'static str` (typically from `include_str!`) so
    /// the cache can key by pointer identity.
    fn dispatch_compute(
        &self,
        shader_source: &'static str,
        bindings: &[GpuBuffer],
        n_pixels: u32,
        output_idx: usize,
    ) -> Vec<f32> {
        let t_start = web_time::Instant::now();
        let layout_entries: Vec<wgpu::BindGroupLayoutEntry> = bindings
            .iter()
            .enumerate()
            .map(|(i, b)| wgpu::BindGroupLayoutEntry {
                binding: i as u32,
                visibility: wgpu::ShaderStages::COMPUTE,
                ty: wgpu::BindingType::Buffer {
                    ty: b.binding_type,
                    has_dynamic_offset: false,
                    min_binding_size: None,
                },
                count: None,
            })
            .collect();
        let entries_for_compile = layout_entries.clone();
        let cache = self.get_or_compile_pipeline(shader_source, || entries_for_compile);
        let key = shader_source.as_ptr() as usize;
        let cached = cache.get(&key).expect("pipeline just inserted");
        let pipeline = &cached.pipeline;
        let bind_group_layout = &cached.bind_group_layout;
        let t_compile = t_start.elapsed();

        // Create GPU buffers
        let gpu_buffers: Vec<wgpu::Buffer> = bindings
            .iter()
            .map(|b| {
                self.device
                    .create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
                        label: Some("buffer"),
                        contents: &b.data,
                        usage: b.usage,
                    })
            })
            .collect();

        let bind_entries: Vec<wgpu::BindGroupEntry> = gpu_buffers
            .iter()
            .enumerate()
            .map(|(i, buf)| wgpu::BindGroupEntry {
                binding: i as u32,
                resource: buf.as_entire_binding(),
            })
            .collect();

        let bind_group = self.device.create_bind_group_t(&wgpu::BindGroupDescriptor {
            label: Some("compute_bind_group"),
            layout: &bind_group_layout,
            entries: &bind_entries,
        });

        // Readback buffer
        let output_size = bindings[output_idx].data.len() as u64;
        let readback = self.device.create_buffer_t(&wgpu::BufferDescriptor {
            label: Some("readback"),
            size: output_size,
            usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });

        // Dispatch
        let workgroup_size = WG_1D;
        let num_workgroups = (n_pixels + workgroup_size - 1) / workgroup_size;

        let mut encoder = self.device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some("compute_pass"),
                timestamp_writes: None,
            });
            pass.set_pipeline(&pipeline);
            pass.set_bind_group(0, &bind_group, &[]);
            pass.dispatch_workgroups(num_workgroups, 1, 1);
        }
        encoder.copy_buffer_to_buffer(&gpu_buffers[output_idx], 0, &readback, 0, output_size);
        self.queue.submit(Some(encoder.finish()));

        // Read back
        let slice = readback.used_slice();
        let (tx, rx) = std::sync::mpsc::channel();
        slice.map_async(wgpu::MapMode::Read, move |r| {
            tx.send(r).unwrap();
        });
        self.device.poll(wgpu::Maintain::Wait);
        rx.recv().unwrap().unwrap();

        let data = slice.get_mapped_range();
        let result: Vec<f32> = bytemuck::cast_slice(&data).to_vec();
        drop(data);
        readback.unmap();
        let _t_total = t_start.elapsed();
        let _ = t_compile;
        result
    }

    /// GPU separable Gaussian blur via two FIR passes (horizontal then vertical).
    /// Kernel weights are computed on CPU and uploaded as a storage buffer.
    /// Two ping-pong image buffers minimize allocations.
    pub fn gaussian_blur_gpu(&self, img: &ImageBuf, sigma: f32) -> ImageBuf {
        let radius = fir_blur_radius(sigma);
        let kernel_size = (2 * radius + 1) as usize;

        // Pre-compute normalized Gaussian kernel on CPU.
        let sigma_f64 = sigma as f64;
        let two_sigma_sq = 2.0 * sigma_f64 * sigma_f64;
        let mut kernel = Vec::with_capacity(kernel_size);
        let r_i32 = radius as i32;
        for i in 0..kernel_size {
            let x = (i as i32 - r_i32) as f64;
            kernel.push((-x * x / two_sigma_sq).exp());
        }
        let sum: f64 = kernel.iter().sum();
        let kernel_f32: Vec<f32> = kernel.into_iter().map(|v| (v / sum) as f32).collect();

        let w = img.width;
        let h = img.height;
        let n_pixels = (w as usize) * (h as usize);
        let img_bytes = n_pixels * 3 * 4;

        let make_buf = |label: &str| {
            self.device.create_buffer_t(&wgpu::BufferDescriptor {
                label: Some(label),
                size: img_bytes as u64,
                usage: wgpu::BufferUsages::STORAGE
                    | wgpu::BufferUsages::COPY_DST
                    | wgpu::BufferUsages::COPY_SRC,
                mapped_at_creation: false,
            })
        };
        let buf_in = make_buf("blur_in");
        let buf_mid = make_buf("blur_mid");
        let buf_out = make_buf("blur_out");

        let input_f32 = scalars_to_f32(&img.data);
        self.queue
            .write_buffer(&buf_in, 0, bytemuck::cast_slice(&input_f32));

        let kernel_buf = self
            .device
            .create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
                label: Some("gaussian_kernel"),
                contents: bytemuck::cast_slice(&kernel_f32),
                usage: wgpu::BufferUsages::STORAGE,
            });

        #[repr(C)]
        #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
        struct Params {
            width: u32,
            height: u32,
            radius: u32,
            _pad: u32,
        }
        let params = Params {
            width: w,
            height: h,
            radius,
            _pad: 0,
        };
        let params_buf = self
            .device
            .create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
                label: Some("gaussian_params"),
                contents: bytemuck::bytes_of(&params),
                usage: wgpu::BufferUsages::UNIFORM,
            });

        let layout = &[
            wgpu::BufferBindingType::Uniform,
            wgpu::BufferBindingType::Storage { read_only: true },
            wgpu::BufferBindingType::Storage { read_only: true },
            wgpu::BufferBindingType::Storage { read_only: false },
        ];
        let h_pipe = self.cached_pipeline(
            include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_h.wgsl"),
            layout,
        );
        let v_pipe = self.cached_pipeline(
            include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_v.wgsl"),
            layout,
        );

        let bg_h = self.device.create_bind_group_t(&wgpu::BindGroupDescriptor {
            label: Some("bg_blur_h"),
            layout: &h_pipe.layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: params_buf.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: buf_in.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: kernel_buf.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 3,
                    resource: buf_mid.as_entire_binding(),
                },
            ],
        });
        let bg_v = self.device.create_bind_group_t(&wgpu::BindGroupDescriptor {
            label: Some("bg_blur_v"),
            layout: &v_pipe.layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: params_buf.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: buf_mid.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: kernel_buf.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 3,
                    resource: buf_out.as_entire_binding(),
                },
            ],
        });

        let readback = self.device.create_buffer_t(&wgpu::BufferDescriptor {
            label: Some("blur_readback"),
            size: img_bytes as u64,
            usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });

        let wg_x = w.div_ceil(16);
        let wg_y = h.div_ceil(16);
        let mut encoder = self.device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some("blur_h"),
                timestamp_writes: None,
            });
            pass.set_pipeline(&h_pipe.pipeline);
            pass.set_bind_group(0, &bg_h, &[]);
            pass.dispatch_workgroups(wg_x, wg_y, 1);
        }
        {
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some("blur_v"),
                timestamp_writes: None,
            });
            pass.set_pipeline(&v_pipe.pipeline);
            pass.set_bind_group(0, &bg_v, &[]);
            pass.dispatch_workgroups(wg_x, wg_y, 1);
        }
        encoder.copy_buffer_to_buffer(&buf_out, 0, &readback, 0, img_bytes as u64);
        self.queue.submit(Some(encoder.finish()));

        let slice = readback.used_slice();
        let (tx, rx) = std::sync::mpsc::channel();
        slice.map_async(wgpu::MapMode::Read, move |r| {
            tx.send(r).unwrap();
        });
        self.device.poll(wgpu::Maintain::Wait);
        rx.recv().unwrap().unwrap();
        let data = slice.get_mapped_range();
        let out_f32: Vec<f32> = bytemuck::cast_slice(&data).to_vec();
        drop(data);
        readback.unmap();

        ImageBuf::from_data(w, h, f32_to_scalars(out_f32))
    }

    /// Blur `img` with every sigma in `sigmas`, all within a single command
    /// buffer. One upload, N pairs of H/V dispatches, one submit, one
    /// readback that fans out into N output `ImageBuf`s.
    ///
    /// Used by halation (multi-bounce blurs of the same source) and any
    /// caller that needs the same input at several radii.
    pub fn gaussian_blur_multi_gpu(&self, img: &ImageBuf, sigmas: &[f32]) -> Vec<ImageBuf> {
        assert!(!sigmas.is_empty(), "gaussian_blur_multi_gpu: empty sigmas");

        let w = img.width;
        let h = img.height;
        let n_pixels = (w as usize) * (h as usize);
        let img_bytes = n_pixels * 3 * 4;

        let make_buf = |label: &str| {
            self.device.create_buffer_t(&wgpu::BufferDescriptor {
                label: Some(label),
                size: img_bytes as u64,
                usage: wgpu::BufferUsages::STORAGE
                    | wgpu::BufferUsages::COPY_DST
                    | wgpu::BufferUsages::COPY_SRC,
                mapped_at_creation: false,
            })
        };

        // Input is uploaded once. Mid is shared between the H and V passes
        // of each sigma — wgpu inserts a barrier between compute passes so
        // pass N's H write of `mid` waits on pass N-1's V read.
        let buf_in = make_buf("blur_multi_in");
        let buf_mid = make_buf("blur_multi_mid");

        let input_f32 = scalars_to_f32(&img.data);
        self.queue
            .write_buffer(&buf_in, 0, bytemuck::cast_slice(&input_f32));

        // One output buffer per sigma.
        let bufs_out: Vec<_> = (0..sigmas.len())
            .map(|i| make_buf(&format!("blur_multi_out_{i}")))
            .collect();

        // Pipelines (cached across calls).
        let layout = &[
            wgpu::BufferBindingType::Uniform,
            wgpu::BufferBindingType::Storage { read_only: true },
            wgpu::BufferBindingType::Storage { read_only: true },
            wgpu::BufferBindingType::Storage { read_only: false },
        ];
        let h_pipe = self.cached_pipeline(
            include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_h.wgsl"),
            layout,
        );
        let v_pipe = self.cached_pipeline(
            include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_v.wgsl"),
            layout,
        );

        #[repr(C)]
        #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
        struct Params {
            width: u32,
            height: u32,
            radius: u32,
            _pad: u32,
        }

        // Pre-build per-sigma kernel/params/bind groups. The struct owns
        // the kernel/params buffers so they outlive the encoder.
        #[allow(dead_code)]
        struct PerSigma {
            params_buf: wgpu::Buffer,
            kernel_buf: wgpu::Buffer,
            bg_h: wgpu::BindGroup,
            bg_v: wgpu::BindGroup,
        }

        let per_sigma: Vec<PerSigma> = sigmas
            .iter()
            .enumerate()
            .map(|(i, &sigma)| {
                let sigma = sigma.max(0.01);
                let radius = fir_blur_radius(sigma);
                let kernel_size = (2 * radius + 1) as usize;
                let sigma_f64 = sigma as f64;
                let two_sigma_sq = 2.0 * sigma_f64 * sigma_f64;
                let r_i32 = radius as i32;
                let mut kernel = Vec::with_capacity(kernel_size);
                for k in 0..kernel_size {
                    let x = (k as i32 - r_i32) as f64;
                    kernel.push((-x * x / two_sigma_sq).exp());
                }
                let sum: f64 = kernel.iter().sum();
                let kernel_f32: Vec<f32> = kernel.into_iter().map(|v| (v / sum) as f32).collect();

                let kernel_buf =
                    self.device
                        .create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
                            label: Some(&format!("blur_multi_kernel_{i}")),
                            contents: bytemuck::cast_slice(&kernel_f32),
                            usage: wgpu::BufferUsages::STORAGE,
                        });

                let params = Params {
                    width: w,
                    height: h,
                    radius,
                    _pad: 0,
                };
                let params_buf =
                    self.device
                        .create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
                            label: Some(&format!("blur_multi_params_{i}")),
                            contents: bytemuck::bytes_of(&params),
                            usage: wgpu::BufferUsages::UNIFORM,
                        });

                let bg_h = self.device.create_bind_group_t(&wgpu::BindGroupDescriptor {
                    label: Some(&format!("bg_blur_multi_h_{i}")),
                    layout: &h_pipe.layout,
                    entries: &[
                        wgpu::BindGroupEntry {
                            binding: 0,
                            resource: params_buf.as_entire_binding(),
                        },
                        wgpu::BindGroupEntry {
                            binding: 1,
                            resource: buf_in.as_entire_binding(),
                        },
                        wgpu::BindGroupEntry {
                            binding: 2,
                            resource: kernel_buf.as_entire_binding(),
                        },
                        wgpu::BindGroupEntry {
                            binding: 3,
                            resource: buf_mid.as_entire_binding(),
                        },
                    ],
                });
                let bg_v = self.device.create_bind_group_t(&wgpu::BindGroupDescriptor {
                    label: Some(&format!("bg_blur_multi_v_{i}")),
                    layout: &v_pipe.layout,
                    entries: &[
                        wgpu::BindGroupEntry {
                            binding: 0,
                            resource: params_buf.as_entire_binding(),
                        },
                        wgpu::BindGroupEntry {
                            binding: 1,
                            resource: buf_mid.as_entire_binding(),
                        },
                        wgpu::BindGroupEntry {
                            binding: 2,
                            resource: kernel_buf.as_entire_binding(),
                        },
                        wgpu::BindGroupEntry {
                            binding: 3,
                            resource: bufs_out[i].as_entire_binding(),
                        },
                    ],
                });

                PerSigma {
                    params_buf,
                    kernel_buf,
                    bg_h,
                    bg_v,
                }
            })
            .collect();

        // One readback buffer per sigma — wgpu caps a single buffer at
        // ~256 MB on Metal, so a 4×6 MP combined readback would overflow.
        // Per-sigma buffers stay well under the cap (72 MB at 6 MP).
        let readbacks: Vec<_> = (0..sigmas.len())
            .map(|i| {
                self.device.create_buffer_t(&wgpu::BufferDescriptor {
                    label: Some(&format!("blur_multi_readback_{i}")),
                    size: img_bytes as u64,
                    usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
                    mapped_at_creation: false,
                })
            })
            .collect();

        let wg_x = w.div_ceil(16);
        let wg_y = h.div_ceil(16);
        let mut encoder = self.device.create_command_encoder(&Default::default());
        for (i, ps) in per_sigma.iter().enumerate() {
            {
                let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                    label: Some(&format!("blur_multi_h_{i}")),
                    timestamp_writes: None,
                });
                pass.set_pipeline(&h_pipe.pipeline);
                pass.set_bind_group(0, &ps.bg_h, &[]);
                pass.dispatch_workgroups(wg_x, wg_y, 1);
            }
            {
                let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                    label: Some(&format!("blur_multi_v_{i}")),
                    timestamp_writes: None,
                });
                pass.set_pipeline(&v_pipe.pipeline);
                pass.set_bind_group(0, &ps.bg_v, &[]);
                pass.dispatch_workgroups(wg_x, wg_y, 1);
            }
            encoder.copy_buffer_to_buffer(&bufs_out[i], 0, &readbacks[i], 0, img_bytes as u64);
        }
        // `per_sigma` and `bufs_out` are alive until the function returns,
        // which is after `queue.submit()` — so all referenced buffers stay
        // valid for the encoded work.
        self.queue.submit(Some(encoder.finish()));

        // Map every readback, then poll once.
        for rb in &readbacks {
            let slice = rb.used_slice();
            slice.map_async(wgpu::MapMode::Read, |r| r.unwrap());
        }
        self.device.poll(wgpu::Maintain::Wait);

        let mut out_imgs = Vec::with_capacity(sigmas.len());
        for rb in &readbacks {
            let slice = rb.used_slice();
            let data = slice.get_mapped_range();
            let chunk: Vec<f32> = bytemuck::cast_slice(&data).to_vec();
            out_imgs.push(ImageBuf::from_data(w, h, f32_to_scalars(chunk)));
            drop(data);
            rb.unmap();
        }

        out_imgs
    }

    /// GPU-resident pipeline: runs the front pass (hanatos LUT lookup or
    /// mallett matmul), highlight boost, camera diffusion/lens blur,
    /// halation, density curves, DIR, grain, print spectral, enlarger
    /// diffusion, scan spectral, glare, gamut compression, scanner lens blur,
    /// and unsharp as a single command buffer with ping-pong image storage.
    /// Only one upload at the start and one readback at the end.
    pub fn run_film_chain(&self, p: &crate::FilmChainParams<'_>) -> ImageBuf {
        let t_start = web_time::Instant::now();
        // Pull all references into locals so the existing body below
        // doesn't need a rewrite — only the param sources change.
        let image = p.image;
        let film_log_exposure = p.film_log_exposure;
        let film_density_curves_normalized = p.film_density_curves_normalized;
        let film_gamma = p.film_gamma;
        let film_channel_density = p.film_channel_density;
        let film_base_density = p.film_base_density;
        let print_illuminant = p.print_illuminant;
        let print_sensitivity = p.print_sensitivity;
        let print_normalization_factor = p.print_normalization_factor;
        let print_log_exposure = p.print_log_exposure;
        let print_density_curves = p.print_density_curves;
        let print_gamma = p.print_gamma;
        let preflash = p.preflash;
        let print_channel_density = p.print_channel_density;
        let print_base_density = p.print_base_density;
        let viewing_illuminant = p.viewing_illuminant;
        let scan_normalization = p.scan_normalization;
        let scan_xyz_to_rgb = p.scan_xyz_to_rgb;

        let n_pixels = image.pixel_count() as u32;
        let img_bytes = n_pixels as usize * 3 * 4;
        begin_frame();

        // The chain's full-frame buffers (each holds H*W*3 f32 values): the ping-pong pair buf_a / buf_b and one scratch, buf_c.
        // Every stage works in these three, whatever it needs beyond its input: it writes a scratch whole before it reads it and
        // leaves nothing there for a later stage. Until 6.12 each stage had its own (halation three, the smooth fields' six shrunk
        // copies, the packed output, in the export the grain, with Hyper Sharpness two more): 258 MB of frame buffers at the
        // 2000x1500 preview against 120 with the readback (measured 2026-12-23), though no two stages run at the same time.
        let make_img_buf = |label: &str| {
            // Fully written (input pass / front pass / upload) before any read.
            self.device.create_buffer_overwritten_t(&wgpu::BufferDescriptor {
                label: Some(label),
                size: self.chain_buf_bytes(image.width, image.height),
                usage: wgpu::BufferUsages::STORAGE
                    | wgpu::BufferUsages::COPY_DST
                    | wgpu::BufferUsages::COPY_SRC,
                mapped_at_creation: false,
            })
        };
        let mappable = self
            .device
            .features()
            .contains(wgpu::Features::MAPPABLE_PRIMARY_BUFFERS);

        // buf_a is the input/ping-pong buffer. The dominant per-frame cost was
        // the input upload: `queue.write_buffer` stages CPU→GPU through a slow
        // (~0.5 GB/s) blit on this unified-memory GPU. With
        // MAPPABLE_PRIMARY_BUFFERS we create buf_a already mapped (MAP_WRITE)
        // and memcpy the input straight into its (shared) memory — no staging.
        let (input_req, pack_req) = {
            let mut io = self.io.lock().unwrap();
            (io.input.take(), io.pack.take())
        };
        // Film cache (`FilmCache`): only a preview render (`film_key` is Some only then: core io.film_cache) through the
        // input pass, keyed on the film params (with and without the grain), the input pass, the frame's content and the
        // render's size (full or reduced, cropped or not).
        let film_keys = match (p.film_key, input_req.as_ref()) {
            (Some(keys), Some(req)) if p.scan_film => {
                let io = self.io.lock().unwrap();
                io.preview.as_ref().filter(|_| io.at.is_none()).map(|_| {
                    use std::hash::{Hash, Hasher};
                    let key = |k: u64| {
                        let mut h = std::collections::hash_map::DefaultHasher::new();
                        (k, io.frame_gen, image.width, image.height, &req.wgsl).hash(&mut h);
                        req.uniform.iter().chain(&req.gain_lut).for_each(|v| v.to_bits().hash(&mut h));
                        h.finish()
                    };
                    (key(keys.0), key(keys.1))
                })
            }
            _ => None,
        };
        // The film the chain starts from instead of running the film stage: the developed one (the film stage skipped
        // whole), else the exposed one (the grain runs on it).
        let (developed_film, exposed_film) = match film_keys {
            Some((dev, exp)) => {
                let mut io = self.io.lock().unwrap();
                let bytes = img_bytes as u64;
                match FilmCache::find(&mut io.film.developed, dev, bytes) {
                    Some(b) => (Some(b), None),
                    None => (None, FilmCache::find(&mut io.film.exposed, exp, bytes)),
                }
            }
            None => (None, None),
        };
        let film_hit = developed_film.is_some();
        let exposed_hit = exposed_film.is_some();
        let skip_exposure = film_hit || exposed_hit;
        let input_f32 = scalars_to_f32(&image.data);
        let buf_a = if input_req.is_some() {
            make_img_buf("img_a")   // filled by the input pass
        } else if mappable {
            let buf = self.device.create_buffer_t(&wgpu::BufferDescriptor {
                label: Some("img_a"),
                size: self.chain_buf_bytes(image.width, image.height),
                usage: wgpu::BufferUsages::STORAGE
                    | wgpu::BufferUsages::COPY_DST
                    | wgpu::BufferUsages::COPY_SRC
                    | wgpu::BufferUsages::MAP_WRITE,
                mapped_at_creation: true,
            });
            buf.slice(..img_bytes as u64)
                .get_mapped_range_mut()
                .copy_from_slice(bytemuck::cast_slice(&input_f32));
            buf.unmap();
            buf
        } else {
            let buf = make_img_buf("img_a");
            self.queue
                .write_buffer(&buf, 0, bytemuck::cast_slice(&input_f32));
            buf
        };

        // buf_b holds the final RGB. With MAPPABLE_PRIMARY_BUFFERS we add
        // MAP_READ so it can be mapped directly for a zero-copy readback,
        // skipping the slow Private→Shared blit on unified memory.
        let buf_b = {
            let mut usage = wgpu::BufferUsages::STORAGE
                | wgpu::BufferUsages::COPY_DST
                | wgpu::BufferUsages::COPY_SRC;
            if mappable {
                usage |= wgpu::BufferUsages::MAP_READ;
            }
            self.device.create_buffer_overwritten_t(&wgpu::BufferDescriptor {
                label: Some("img_b"),
                size: img_bytes as u64,
                usage,
                mapped_at_creation: false,
            })
        };

        let buf_c = make_img_buf("img_c");

        // Static (LUT) buffers — uploaded once.
        let mk_storage = |label: &'static str, bytes: &[u8]| self.static_storage(label, bytes);
        let mk_uniform = |label: &str, bytes: &[u8]| {
            self.device
                .create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
                    label: Some(label),
                    contents: bytes,
                    usage: wgpu::BufferUsages::UNIFORM,
                })
        };

        // ── Pre-compute every static GPU-side buffer ─────────────────────
        // Filming density curves — already normalized by caller.
        let film_log_exp_f32: Vec<f32> = film_log_exposure.iter().map(|&v| v as f32).collect();
        let film_curves_f32: Vec<f32> = film_density_curves_normalized
            .iter()
            .flat_map(|r| r.iter().map(|&v| if v.is_nan() { 0.0 } else { v as f32 }))
            .collect();
        let film_log_exp_buf = mk_storage("film_log_exp", bytemuck::cast_slice(&film_log_exp_f32));
        let film_curves_buf = mk_storage("film_curves", bytemuck::cast_slice(&film_curves_f32));

        // ── Param structs ────────────────────────────────────────────────
        // Front pass (hanatos LUT lookup or mallett matmul). Both shaders
        // share this uniform layout; `lut_size` is hanatos-only (0 for
        // mallett, where the field is a pad).
        #[repr(C)]
        #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
        struct FrontParams {
            width: u32,
            height: u32,
            lut_size: u32,
            _pad: u32,
            col0: [f32; 4],
            col1: [f32; 4],
            col2: [f32; 4],
        }
        let (m, front_lut_size) = match &p.front {
            crate::FrontPass::Hanatos2025 {
                tc_lut,
                rgb_to_adapted_xyz,
            } => (rgb_to_adapted_xyz, tc_lut.size as u32),
            crate::FrontPass::Mallett2019 { matrix } => (matrix, 0u32),
        };
        let front_params = FrontParams {
            width: image.width,
            height: image.height,
            lut_size: front_lut_size,
            _pad: 0,
            col0: [m[0][0] as f32, m[1][0] as f32, m[2][0] as f32, 0.0],
            col1: [m[0][1] as f32, m[1][1] as f32, m[2][1] as f32, 0.0],
            col2: [m[0][2] as f32, m[1][2] as f32, m[2][2] as f32, 0.0],
        };
        let front_params_buf = mk_uniform("front_params", bytemuck::bytes_of(&front_params));

        #[repr(C)]
        #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
        struct DensityParams {
            width: u32,
            height: u32,
            k: u32,
            uniform_grid: u32,
            gamma_inv: [f32; 3],
            _pad: f32,
        }
        let film_density_params = DensityParams {
            width: image.width,
            height: image.height,
            k: film_log_exposure.len() as u32,
            uniform_grid: if is_uniform(film_log_exposure) { 1 } else { 0 },
            gamma_inv: [(1.0 / film_gamma) as f32; 3],
            _pad: 0.0,
        };
        let film_density_params_buf =
            mk_uniform("film_dens_params", bytemuck::bytes_of(&film_density_params));

        let has_enlarger_diffusion = p.enlarger_diffusion.is_some();
        let print_exposure_scale = p.print_exposure_scale as f32;

        // Frontier scanner: trilinear lookup in the CPU-built LUT. The table
        // goes through the static-buffer cache, so it is re-uploaded only when
        // its contents change (i.e. when `scanner.frontier.*` changed).
        #[repr(C)]
        #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
        struct ScanLutParams {
            width: u32,
            height: u32,
            steps: u32,
            encoded: u32,
            data_min: [f32; 4],
            inv: [f32; 4],
        }
        // The scan LUT's output straight to the post-scan encoding when no pass in linear light follows it (glare, gamut
        // compression, scanner lens blur, unsharp: none in the web app's defaults): `scan_lut.wgsl` `encoded`.
        let linear_after_scan = p.glare.is_some()
            || p.gamut.is_some()
            || p.scanner_lens_blur_px.is_some_and(|s| s > 0.0)
            || p.unsharp.is_some();
        let scan_lut_encoded = p.frontier.is_some() && p.output_cctf_encoding && !linear_after_scan;
        let scan_lut = p.frontier.as_ref().map(|f| {
            let prm = ScanLutParams {
                width: image.width,
                height: image.height,
                steps: f.steps,
                encoded: scan_lut_encoded as u32,
                data_min: [f.data_min[0], f.data_min[1], f.data_min[2], 0.0],
                inv: [f.inv[0], f.inv[1], f.inv[2], 0.0],
            };
            (
                mk_uniform("scan_lut_params", bytemuck::bytes_of(&prm)),
                mk_storage("scan_lut", bytemuck::cast_slice(f.table)),
            )
        });

        // ── Pre-compile pipelines (cached after first call) ──────────────
        // Each shader's bindings layout is fixed and known here.
        let density_pipe = self.cached_pipeline(
            include_str!("../../spektrafilm-shaders/wgsl/density_curve_interp.wgsl"),
            &[
                wgpu::BufferBindingType::Uniform,
                wgpu::BufferBindingType::Storage { read_only: true },
                wgpu::BufferBindingType::Storage { read_only: true },
                wgpu::BufferBindingType::Storage { read_only: true },
                wgpu::BufferBindingType::Storage { read_only: false },
            ],
        );


        let scan_lut_pipe = scan_lut.as_ref().map(|_| {
            self.cached_pipeline(
                include_str!("../../spektrafilm-shaders/wgsl/scan_lut.wgsl"),
                &[
                    wgpu::BufferBindingType::Uniform,
                    wgpu::BufferBindingType::Storage { read_only: true },
                    wgpu::BufferBindingType::Storage { read_only: true },
                    wgpu::BufferBindingType::Storage { read_only: false },
                ],
            )
        });

        // ── Build bind groups (per dispatch, but no buffer creation) ─────
        let workgroup_size = WG_1D;

        // Front pass: hanatos (params + rgb_in + tc_lut + raw_out) or mallett
        // (params + rgb_in + raw_out). The tc_lut buffer rides along in the
        // tuple to outlive the encoder on the hanatos arm.
        let (front_pipe, bg_front, _front_tc_lut) = match &p.front {
            crate::FrontPass::Hanatos2025 { tc_lut, .. } => {
                let tc_lut_buf = self.static_storage_f64("tc_lut", &tc_lut.data);
                let pipe = self.cached_pipeline(
                    include_str!("../../spektrafilm-shaders/wgsl/hanatos2025_rgb_to_raw.wgsl"),
                    &[
                        wgpu::BufferBindingType::Uniform,
                        wgpu::BufferBindingType::Storage { read_only: true },
                        wgpu::BufferBindingType::Storage { read_only: true },
                        wgpu::BufferBindingType::Storage { read_only: false },
                    ],
                );
                let bg = self.device.create_bind_group_t(&wgpu::BindGroupDescriptor {
                    label: Some("bg_hanatos"),
                    layout: &pipe.layout,
                    entries: &[
                        wgpu::BindGroupEntry {
                            binding: 0,
                            resource: front_params_buf.as_entire_binding(),
                        },
                        wgpu::BindGroupEntry {
                            binding: 1,
                            resource: buf_a.as_entire_binding(),
                        }, // rgb_in
                        wgpu::BindGroupEntry {
                            binding: 2,
                            resource: tc_lut_buf.as_entire_binding(),
                        },
                        wgpu::BindGroupEntry {
                            binding: 3,
                            resource: buf_b.as_entire_binding(),
                        }, // raw_out
                    ],
                });
                (pipe, bg, Some(tc_lut_buf))
            }
            crate::FrontPass::Mallett2019 { .. } => {
                let pipe = self.cached_pipeline(
                    include_str!("../../spektrafilm-shaders/wgsl/mallett_rgb_to_raw.wgsl"),
                    &[
                        wgpu::BufferBindingType::Uniform,
                        wgpu::BufferBindingType::Storage { read_only: true },
                        wgpu::BufferBindingType::Storage { read_only: false },
                    ],
                );
                let bg = self.device.create_bind_group_t(&wgpu::BindGroupDescriptor {
                    label: Some("bg_mallett"),
                    layout: &pipe.layout,
                    entries: &[
                        wgpu::BindGroupEntry {
                            binding: 0,
                            resource: front_params_buf.as_entire_binding(),
                        },
                        wgpu::BindGroupEntry {
                            binding: 1,
                            resource: buf_a.as_entire_binding(),
                        }, // rgb_in
                        wgpu::BindGroupEntry {
                            binding: 2,
                            resource: buf_b.as_entire_binding(),
                        }, // raw_out
                    ],
                });
                (pipe, bg, None)
            }
        };
        // After the front pass: log10 + density curve interp into normalized
        // film curves. The front pass outputs raw (not log_raw), so a small
        // log10 shader transforms buf_b in-place, then density_curve_interp
        // reads buf_b → buf_a.

        let bg_log10 = {
            let pipe = self.cached_pipeline(
                include_str!("../../spektrafilm-shaders/wgsl/log10_inplace.wgsl"),
                &[
                    wgpu::BufferBindingType::Uniform,
                    wgpu::BufferBindingType::Storage { read_only: false },
                ],
            );
            #[repr(C)]
            #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
            struct Log10Params {
                // WGSL struct: `n: u32 + _pad: vec3<u32>`. vec3 has 16-byte alignment,
                // so the struct is 32 bytes total. We pad on the Rust side accordingly.
                n_pixels: u32,
                _pad: [u32; 7],
            }
            let log10_params_buf = mk_uniform(
                "log10_params",
                bytemuck::bytes_of(&Log10Params {
                    n_pixels,
                    _pad: [0; 7],
                }),
            );
            let bg = self.device.create_bind_group_t(&wgpu::BindGroupDescriptor {
                label: Some("bg_log10"),
                layout: &pipe.layout,
                entries: &[
                    wgpu::BindGroupEntry {
                        binding: 0,
                        resource: log10_params_buf.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 1,
                        resource: buf_b.as_entire_binding(),
                    },
                ],
            });
            // Return both the buffer (to keep it alive) and the bind group.
            (pipe, bg, log10_params_buf)
        };

        let bg_density_film = self.device.create_bind_group_t(&wgpu::BindGroupDescriptor {
            label: Some("bg_density_film"),
            layout: &density_pipe.layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: film_density_params_buf.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: buf_b.as_entire_binding(),
                }, // log_raw
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: film_log_exp_buf.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 3,
                    resource: film_curves_buf.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 4,
                    resource: buf_a.as_entire_binding(),
                }, // density_cmy
            ],
        });

        let bg_scan_lut = scan_lut.as_ref().zip(scan_lut_pipe.as_ref()).map(|((prm, table), pipe)| {
            self.device.create_bind_group_t(&wgpu::BindGroupDescriptor {
                label: Some("bg_scan_lut"),
                layout: &pipe.layout,
                entries: &[
                    wgpu::BindGroupEntry { binding: 0, resource: prm.as_entire_binding() },
                    wgpu::BindGroupEntry { binding: 1, resource: buf_a.as_entire_binding() },
                    wgpu::BindGroupEntry { binding: 2, resource: table.as_entire_binding() },
                    wgpu::BindGroupEntry { binding: 3, resource: buf_b.as_entire_binding() },
                ],
            })
        });

        // Printing (print_spectral + the print density curve): only when the print is scanned, not the film itself.
        let print_passes = (!p.scan_film).then(|| {
            // Film spectral data (for printing pass).
            let (film_cd_f32, mut film_bd_f32) = sanitize_spectral_inputs(
                film_channel_density,
                film_base_density,
                film_channel_density.len(),
            );
            film_bd_f32.resize(film_channel_density.len(), 0.0);
            let film_cd_buf = mk_storage("film_cd", bytemuck::cast_slice(&film_cd_f32));
            let film_bd_buf = mk_storage("film_bd", bytemuck::cast_slice(&film_bd_f32));

            let print_illu_f32: Vec<f32> = print_illuminant.iter().map(|&v| v as f32).collect();
            let print_sens_f32: Vec<f32> = print_sensitivity
                .iter()
                .flat_map(|r| r.iter().map(|&v| if v.is_nan() { 0.0 } else { v as f32 }))
                .collect();
            let print_illu_buf = mk_storage("print_illu", bytemuck::cast_slice(&print_illu_f32));
            let print_sens_buf = mk_storage("print_sens", bytemuck::cast_slice(&print_sens_f32));

            // Print density curves (RAW, no normalization for print path).
            let print_log_exp_f32: Vec<f32> = print_log_exposure.iter().map(|&v| v as f32).collect();
            let print_curves_f32: Vec<f32> = print_density_curves
                .iter()
                .flat_map(|r| r.iter().map(|&v| if v.is_nan() { 0.0 } else { v as f32 }))
                .collect();
            let print_log_exp_buf =
                mk_storage("print_log_exp", bytemuck::cast_slice(&print_log_exp_f32));
            let print_curves_buf = mk_storage("print_curves", bytemuck::cast_slice(&print_curves_f32));

            #[repr(C)]
            #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
            struct PrintParams {
                width: u32,
                height: u32,
                n_wavelengths: u32,
                normalization_factor: f32,
                preflash: [f32; 3],
                _pad: f32,
            }
            let print_norm_for_shader = if has_enlarger_diffusion && print_exposure_scale != 0.0 {
                (print_normalization_factor / p.print_exposure_scale) as f32
            } else {
                print_normalization_factor as f32
            };
            let print_params = PrintParams {
                width: image.width,
                height: image.height,
                n_wavelengths: film_channel_density.len() as u32,
                normalization_factor: print_norm_for_shader,
                preflash: [preflash[0] as f32, preflash[1] as f32, preflash[2] as f32],
                _pad: 0.0,
            };
            let print_params_buf = mk_uniform("print_params", bytemuck::bytes_of(&print_params));

            let print_density_params = DensityParams {
                width: image.width,
                height: image.height,
                k: print_log_exposure.len() as u32,
                uniform_grid: if is_uniform(print_log_exposure) { 1 } else { 0 },
                gamma_inv: [(1.0 / print_gamma) as f32; 3],
                _pad: 0.0,
            };
            let print_density_params_buf = mk_uniform(
                "print_dens_params",
                bytemuck::bytes_of(&print_density_params),
            );

            let print_pipe = self.cached_pipeline(
                include_str!("../../spektrafilm-shaders/wgsl/print_spectral.wgsl"),
                &[
                    wgpu::BufferBindingType::Uniform,
                    wgpu::BufferBindingType::Storage { read_only: true },
                    wgpu::BufferBindingType::Storage { read_only: true },
                    wgpu::BufferBindingType::Storage { read_only: true },
                    wgpu::BufferBindingType::Storage { read_only: true },
                    wgpu::BufferBindingType::Storage { read_only: true },
                    wgpu::BufferBindingType::Storage { read_only: false },
                ],
            );
            let bg_print = self.device.create_bind_group_t(&wgpu::BindGroupDescriptor {
                label: Some("bg_print"),
                layout: &print_pipe.layout,
                entries: &[
                    wgpu::BindGroupEntry {
                        binding: 0,
                        resource: print_params_buf.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 1,
                        resource: buf_a.as_entire_binding(),
                    }, // density_cmy
                    wgpu::BindGroupEntry {
                        binding: 2,
                        resource: film_cd_buf.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 3,
                        resource: film_bd_buf.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 4,
                        resource: print_illu_buf.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 5,
                        resource: print_sens_buf.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 6,
                        resource: buf_b.as_entire_binding(),
                    }, // log_raw_print
                ],
            });
            let bg_density_print = self.device.create_bind_group_t(&wgpu::BindGroupDescriptor {
                label: Some("bg_density_print"),
                layout: &density_pipe.layout,
                entries: &[
                    wgpu::BindGroupEntry {
                        binding: 0,
                        resource: print_density_params_buf.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 1,
                        resource: buf_b.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 2,
                        resource: print_log_exp_buf.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 3,
                        resource: print_curves_buf.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 4,
                        resource: buf_a.as_entire_binding(),
                    },
                ],
            });
            (print_pipe, bg_print, bg_density_print)
        });
        // The spectral scan: only without a scan LUT (the Frontier's or the narrowband one).
        let spectral_scan = scan_lut.is_none().then(|| {
            // Spectral dye-density data for the scanning pass. For scan_film we
            // scan the developed film directly, so feed the film's spectral
            // densities; otherwise the print's. (print_spectral uses
            // sensitivity, not these — this buffer feeds only scan_spectral.)
            let (scan_cd_src, scan_bd_src): (&[[f64; 3]], &[f64]) = if p.scan_film {
                (film_channel_density, film_base_density)
            } else {
                (print_channel_density, print_base_density)
            };
            let (scan_cd_f32, mut scan_bd_f32) =
                sanitize_spectral_inputs(scan_cd_src, scan_bd_src, scan_cd_src.len());
            scan_bd_f32.resize(scan_cd_src.len(), 0.0);
            let scan_cd_buf = mk_storage("scan_cd", bytemuck::cast_slice(&scan_cd_f32));
            let scan_bd_buf = mk_storage("scan_bd", bytemuck::cast_slice(&scan_bd_f32));

            let view_illu_f32: Vec<f32> = viewing_illuminant.iter().map(|&v| v as f32).collect();
            let view_illu_buf = mk_storage("view_illu", bytemuck::cast_slice(&view_illu_f32));
            let cmf_x_buf = mk_storage(
                "cmf_x",
                bytemuck::cast_slice(&spektrafilm_math::spectral::CMF_X),
            );
            let cmf_y_buf = mk_storage(
                "cmf_y",
                bytemuck::cast_slice(&spektrafilm_math::spectral::CMF_Y),
            );
            let cmf_z_buf = mk_storage(
                "cmf_z",
                bytemuck::cast_slice(&spektrafilm_math::spectral::CMF_Z),
            );

            #[repr(C)]
            #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
            struct ScanParams {
                width: u32,
                height: u32,
                n_wavelengths: u32,
                normalization: f32,
                col0: [f32; 4],
                col1: [f32; 4],
                col2: [f32; 4],
                bw: [f32; 4],
            }
            let s = scan_xyz_to_rgb;
            // B&W/slide luminance remap (m, q); z=1 enables it in the shader.
            // w=1 skips the shader's [0,1] clamp — required when the gamut
            // compression pass follows (it needs the out-of-gamut values).
            let skip_clamp = if p.gamut.is_some() { 1.0 } else { 0.0 };
            let bw = match p.bw_xyz_remap {
                Some((m, q)) => [m as f32, q as f32, 1.0, skip_clamp],
                None => [1.0, 0.0, 0.0, skip_clamp],
            };
            let scan_params = ScanParams {
                width: image.width,
                height: image.height,
                n_wavelengths: scan_cd_src.len() as u32,
                normalization: scan_normalization as f32,
                col0: [s[0][0] as f32, s[1][0] as f32, s[2][0] as f32, 0.0],
                col1: [s[0][1] as f32, s[1][1] as f32, s[2][1] as f32, 0.0],
                col2: [s[0][2] as f32, s[1][2] as f32, s[2][2] as f32, 0.0],
                bw,
            };
            let scan_params_buf = mk_uniform("scan_params", bytemuck::bytes_of(&scan_params));

            let scan_pipe = self.cached_pipeline(
                include_str!("../../spektrafilm-shaders/wgsl/scan_spectral.wgsl"),
                &[
                    wgpu::BufferBindingType::Uniform,
                    wgpu::BufferBindingType::Storage { read_only: true },
                    wgpu::BufferBindingType::Storage { read_only: true },
                    wgpu::BufferBindingType::Storage { read_only: true },
                    wgpu::BufferBindingType::Storage { read_only: true },
                    wgpu::BufferBindingType::Storage { read_only: true },
                    wgpu::BufferBindingType::Storage { read_only: true },
                    wgpu::BufferBindingType::Storage { read_only: true },
                    wgpu::BufferBindingType::Storage { read_only: false },
                ],
            );
            let bg_scan = self.device.create_bind_group_t(&wgpu::BindGroupDescriptor {
                label: Some("bg_scan"),
                layout: &scan_pipe.layout,
                entries: &[
                    wgpu::BindGroupEntry {
                        binding: 0,
                        resource: scan_params_buf.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 1,
                        resource: buf_a.as_entire_binding(),
                    }, // density_print
                    wgpu::BindGroupEntry {
                        binding: 2,
                        resource: scan_cd_buf.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 3,
                        resource: scan_bd_buf.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 4,
                        resource: view_illu_buf.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 5,
                        resource: cmf_x_buf.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 6,
                        resource: cmf_y_buf.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 7,
                        resource: cmf_z_buf.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 8,
                        resource: buf_b.as_entire_binding(),
                    }, // final rgb
                ],
            });

            (scan_pipe, bg_scan)
        });

        // Readback buffer (for the final image only) — only needed when we
        // can't map buf_b directly. Skipping it on the mappable path also
        // avoids allocating a second full-image buffer per frame.
        let readback_bytes = if pack_req.is_some() { n_pixels as u64 * 4 } else { img_bytes as u64 };
        let readback = (!mappable || pack_req.is_some()).then(|| {
            // Fully overwritten by the copy below.
            self.device.create_buffer_overwritten_t(&wgpu::BufferDescriptor {
                label: Some("readback"),
                size: readback_bytes,
                usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            })
        });

        // ── Halation auxiliary buffers + bind groups (only if active) ────
        // In place on buf_b, with buf_a (the RGB input, spent) and buf_c as scratch. None of this is touched when `p.halation` is
        // `None`.
        let halation_state = p.halation.as_ref().filter(|_| !skip_exposure).map(|hp| {
            build_halation_state(
                &self.device,
                hp,
                image.width,
                image.height,
                &buf_a,
                &buf_b,
                &buf_c,
                self,
            )
        });

        // ── Highlight boost state ────────────────────────────────────────
        // Runs on raw film exposure immediately after the front pass.
        let highlight_state = p.highlight_boost.as_ref().filter(|_| !skip_exposure).map(|hp| {
            build_highlight_boost_state(&self.device, hp, n_pixels, &buf_b, self)
        });

        // ── Camera diffusion filter state ────────────────────────────────
        // Applied on the raw film exposure (buf_b) right after hanatos and
        // before halation, matching the CPU filming order. Owns its own
        // downsampled scratch buffers.
        let diffusion_state = p.diffusion.as_ref().filter(|_| !skip_exposure).map(|plan| {
            build_diffusion_state(&self.device, plan, image.width, image.height, &buf_b, self)
        });

        // ── Unsharp mask state ───────────────────────────────────────────
        // Last pass before readback. Blurs buf_b → buf_c (via buf_a mid),
        // then combines: buf_a = (1+amount)*buf_b - amount*buf_c, copied
        // back to buf_b (wgpu aliasing rules: not in place).
        let unsharp_state = p.unsharp.as_ref().map(|up| {
            build_unsharp_state(
                &self.device,
                up,
                image.width,
                image.height,
                &buf_a,
                &buf_b,
                &buf_c,
                self,
            )
        });

        // ── Output gamut compression state ───────────────────────────────
        // Single per-pixel dispatch in place on buf_b, after glare and
        // before unsharp (the CPU scanning order). The C_max table is
        // baked once at pipeline construction; only the upload happens here.
        let gamut_state = p
            .gamut
            .as_ref()
            .map(|gp| build_gamut_state(&self.device, gp, &buf_b, n_pixels, self));

        // ── Glare state ──────────────────────────────────────────────────
        // Applied in place on buf_b (the scan_spectral output) just before
        // readback. Generates per-pixel lognormal noise into a scratch
        // buffer, optionally blurs it, then adds `g * rgb_offset[c]` to
        // the image. Uses buf_a (free after scan_spectral consumed
        // density_cmy) and one fresh scratch buffer.
        let glare_state = p.glare.as_ref().map(|gp| {
            build_glare_state(
                &self.device,
                gp,
                image.width,
                image.height,
                &buf_a,
                &buf_b,
                self,
            )
        });

        // The scanner's optics on the density in buf_a just before the scan (after the film cache's copy: the machine is not the
        // film's); buf_b is free there.
        let scanner_optics_state = p.scanner_optics_px.map(|sigma| {
            build_simple_blur_state(&self.device, sigma, image.width, image.height, &buf_a, &buf_b, &buf_c, "scanner_optics", self)
        });

        let scanner_lens_blur_state = p.scanner_lens_blur_px.and_then(|sigma| {
            (sigma > 0.0).then(|| {
                build_simple_blur_state(
                    &self.device,
                    sigma,
                    image.width,
                    image.height,
                    &buf_b,
                    &buf_a,
                    &buf_c,
                    "scanner_lens",
                    self,
                )
            })
        });

        // ── Grain state ──────────────────────────────────────────────────
        // Applied in place on buf_a (density_cmy) after DIR couplers,
        // before print_spectral. Optionally followed by a Gaussian
        // post-blur (uses buf_b as mid, since log_raw_corrected in buf_b
        // is no longer needed after DIR's final density_curve_0).
        let grain_state = p.grain.as_ref().filter(|_| !film_hit).map(|gp| {
            build_grain_state(
                &self.device,
                gp,
                image.width,
                image.height,
                &buf_a,
                &buf_b,
                &buf_c,
                self,
            )
        });

        // ── DIR couplers state ────────────────────────────────────────────
        // Allocated lazily when the DIR stage is active. Reads buf_a (density_cmy from the film density curve), subtracts
        // the correction's diffusion from buf_b (log_raw) and re-interpolates `density_curves_0` back into buf_a. The
        // correction is in buf_c; buf_a is reused as blur scratch once the matmul has read it.
        let dir_state = p.dir_couplers.as_ref().filter(|_| !skip_exposure).map(|dp| {
            build_dir_state(
                &self.device,
                dp,
                image.width,
                image.height,
                &buf_a,
                &buf_b,
                &buf_c,
                self,
            )
        });

        let enlarger_log_to_linear_state = p.enlarger_diffusion.as_ref().map(|_| {
            build_log_to_linear_state(&self.device, n_pixels, print_exposure_scale, &buf_b, self)
        });
        let enlarger_diffusion_state = p.enlarger_diffusion.as_ref().map(|plan| {
            build_diffusion_state(&self.device, plan, image.width, image.height, &buf_b, self)
        });
        let enlarger_linear_to_log_state = p
            .enlarger_diffusion
            .as_ref()
            .map(|_| build_linear_to_log_state(&self.device, n_pixels, &buf_b, self));
        let post_scan_state = (!scan_lut_encoded)
            .then(|| build_post_scan_state(&self.device, n_pixels, p.output_cctf_encoding, &buf_b, self));

        // ── The chain, submitted in stage-sized parts ────────────────────
        // One submit of the whole 3 MP preview ran ~3.5 s on an Adreno 6xx tablet and the Vulkan driver lost the device
        // (VK_ERROR_DEVICE_LOST at vkQueueSubmit, the user's log 2026-12-12; most likely its watchdog on one long submission).
        // Each WebGPU submit is a queue submission of its own: the same passes cut at the stage boundaries (exposure and
        // halation | density and DIR | grain | scan and output) run no longer in all, each part a fraction of it.
        let mut encoder = self.device.create_command_encoder(&Default::default());
        let submit_part = |encoder: &mut wgpu::CommandEncoder| {
            let done = std::mem::replace(encoder, self.device.create_command_encoder(&Default::default()));
            self.queue.submit(Some(done.finish()));
        };
        flush_pending_clears(&mut encoder);
        if let Some(req) = input_req.as_ref().filter(|_| !skip_exposure) {
            self.encode_input_pass(&mut encoder, req, &buf_a, image.width, image.height);
        }
        let dispatch = |encoder: &mut wgpu::CommandEncoder,
                        pipe: &wgpu::ComputePipeline,
                        bg: &wgpu::BindGroup,
                        n: u32| {
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: None,
                timestamp_writes: None,
            });
            pass.set_pipeline(pipe);
            pass.set_bind_group(0, bg, &[]);
            pass.dispatch_workgroups((n + workgroup_size - 1) / workgroup_size, 1, 1);
        };

        // The film stage (1 .. 3c): the developed film it left last time (a cache hit: same input, frame and film), else the
        // exposed one with the grain run on it (only the grain changed), else all of it.
        if let Some(film) = &developed_film {
            encoder.copy_buffer_to_buffer(film, 0, &buf_a, 0, img_bytes as u64);
        } else {
        if let Some(film) = &exposed_film {
            encoder.copy_buffer_to_buffer(film, 0, &buf_a, 0, img_bytes as u64);
        } else {
        // 1. Front pass (hanatos or mallett): buf_a (rgb in) → buf_b (raw)
        dispatch(&mut encoder, &front_pipe.pipeline, &bg_front, n_pixels);
        // 1a. Highlight boost on raw, before optical scatter.
        if let Some(hs) = highlight_state.as_ref() {
            hs.encode_passes(&mut encoder);
        }
        // 1a. Camera diffusion filter in-place on buf_b (raw), before
        //     halation — mirrors the CPU filming order.
        if let Some(ds) = diffusion_state.as_ref() {
            ds.encode_passes(&mut encoder, &buf_b);
        }
        // 1b. Halation in-place on buf_b. Uses buf_a (the input RGB image
        //     is no longer needed) and buf_c as scratch.
        if let Some(hs) = halation_state.as_ref() {
            let wg_xy = (image.width.div_ceil(16), image.height.div_ceil(16));
            hs.encode_passes(&mut encoder, n_pixels, workgroup_size, wg_xy);
        }
        submit_part(&mut encoder);
        // 2. log10 in-place on buf_b: raw → log_raw (3 channels per thread).
        let (log10_pipe, log10_bg, _keepalive) = &bg_log10;
        dispatch(&mut encoder, &log10_pipe.pipeline, log10_bg, n_pixels);
        // 3. Density curve (film, normalized): buf_b (log_raw) → buf_a (density_cmy)
        dispatch(
            &mut encoder,
            &density_pipe.pipeline,
            &bg_density_film,
            n_pixels,
        );
        // 3b. DIR couplers (operates on buf_a, mutates buf_b → log_raw_corrected,
        //     re-interps density curve back into buf_a).
        if let Some(ds) = dir_state.as_ref() {
            let wg_xy = (image.width.div_ceil(16), image.height.div_ceil(16));
            ds.encode_passes(&mut encoder, n_pixels, workgroup_size, wg_xy);
        }
        // The exposed film, when a grain follows (without one it is the developed film).
        if let (Some((_, key)), Some(_)) = (film_keys, grain_state.as_ref()) {
            let mut io = self.io.lock().unwrap();
            let buf = FilmCache::slot(&self.device, &mut io.film.exposed, key, img_bytes as u64);
            encoder.copy_buffer_to_buffer(&buf_a, 0, &buf, 0, img_bytes as u64);
        }
        }
        // 3c. Grain (in place on buf_a, its blur through buf_b).
        if let Some(gs) = grain_state.as_ref() {
            submit_part(&mut encoder);
            let wg_xy = (image.width.div_ceil(16), image.height.div_ceil(16));
            gs.encode_passes(&mut encoder, n_pixels, workgroup_size, wg_xy);
        }
        submit_part(&mut encoder);
        if let Some((key, _)) = film_keys {
            let mut io = self.io.lock().unwrap();
            let buf = FilmCache::slot(&self.device, &mut io.film.developed, key, img_bytes as u64);
            encoder.copy_buffer_to_buffer(&buf_a, 0, &buf, 0, img_bytes as u64);
        }
        }
        // 4 + 5. Printing: print_spectral (buf_a → buf_b) then the print
        //     density curve (buf_b → buf_a). Skipped for scan_film — the
        //     scan pass consumes the film density already in buf_a.
        if let Some((print_pipe, bg_print, bg_density_print)) = print_passes.as_ref() {
            // 4. Print spectral: buf_a → buf_b (log_raw_print)
            dispatch(&mut encoder, &print_pipe.pipeline, bg_print, n_pixels);
            if let (Some(l2l), Some(ds), Some(l2g)) = (
                enlarger_log_to_linear_state.as_ref(),
                enlarger_diffusion_state.as_ref(),
                enlarger_linear_to_log_state.as_ref(),
            ) {
                l2l.encode_passes(&mut encoder, n_pixels);
                ds.encode_passes(&mut encoder, &buf_b);
                l2g.encode_passes(&mut encoder, n_pixels);
            }
            // 5. Density curve (print, raw curves): buf_b → buf_a (density_print)
            dispatch(
                &mut encoder,
                &density_pipe.pipeline,
                bg_density_print,
                n_pixels,
            );
        }
        // 5b. The scanner's optics (scan_film only).
        if let Some(bs) = scanner_optics_state.as_ref() {
            bs.encode_passes(&mut encoder, (image.width.div_ceil(16), image.height.div_ceil(16)), &buf_c, &buf_a);
        }
        // 6. Scan spectral: buf_a → buf_b (final rgb, clamped, NOT sRGB-encoded)
        if let (Some(pipe), Some(bg)) = (scan_lut_pipe.as_ref(), bg_scan_lut.as_ref()) {
            dispatch(&mut encoder, &pipe.pipeline, bg, n_pixels);
        } else if let Some((scan_pipe, bg_scan)) = spectral_scan.as_ref() {
            dispatch(&mut encoder, &scan_pipe.pipeline, bg_scan, n_pixels);
        }
        // 6b. Glare (in place on buf_b).
        if let Some(gs) = glare_state.as_ref() {
            let wg_xy = (image.width.div_ceil(16), image.height.div_ceil(16));
            gs.encode_passes(&mut encoder, n_pixels, workgroup_size, wg_xy);
        }
        // 6c. Output gamut compression (in place on buf_b) — after glare,
        //     before unsharp, mirroring the CPU scanning order.
        if let Some(gs) = gamut_state.as_ref() {
            gs.encode_passes(&mut encoder, n_pixels, workgroup_size);
        }
        // 6d. Scanner lens blur — after glare/gamut, before unsharp.
        if let Some(bs) = scanner_lens_blur_state.as_ref() {
            let wg_xy = (image.width.div_ceil(16), image.height.div_ceil(16));
            bs.encode_passes(&mut encoder, wg_xy, &buf_c, &buf_b);
        }
        // 6d. Unsharp mask — last in-flight pass. Writes the final image
        //     back to buf_b so the readback path below is unchanged.
        if let Some(us) = unsharp_state.as_ref() {
            let wg_xy = (image.width.div_ceil(16), image.height.div_ceil(16));
            us.encode_passes(
                &mut encoder,
                n_pixels,
                workgroup_size,
                wg_xy,
                &buf_a,
                &buf_b,
                img_bytes as u64,
            );
        }
        // 6e. Final clamp + optional sRGB encode. This mirrors
        // Pipeline::apply_post_scan so the resident WGSL path can return
        // display-ready pixels without a CPU full-frame post pass.
        if let Some(ps) = post_scan_state.as_ref() {
            ps.encode_passes(&mut encoder, n_pixels);
        }

        // Zero-copy path: when buf_b is mappable, skip the blit and map it
        // directly below. Otherwise stage it into the MAP_READ readback buffer.
        // With an output pack, the packed RGBA8 is what gets staged.
        // Packed into buf_a, whose density the scan has read.
        let staged = if let Some(req) = pack_req.as_ref() {
            self.encode_pack_pass(&mut encoder, req, &buf_b, &buf_a, n_pixels);
            &buf_a
        } else {
            &buf_b
        };
        if let Some(rb) = readback.as_ref() {
            encoder.copy_buffer_to_buffer(staged, 0, rb, 0, readback_bytes);
        }
        // Everything since function entry: CPU-side param prep, buffer
        // creation/uploads, and command encoding.
        let cpu_setup_ms = t_start.elapsed().as_secs_f32() * 1000.0;
        self.queue.submit(Some(encoder.finish()));

        // Single sync point at the end. Map buf_b directly on the zero-copy
        // path, or the staging buffer otherwise.
        #[cfg(target_arch = "wasm32")]
        {
            // The browser cannot block on the GPU: start the map and hand back
            // an empty image; the caller awaits `take_readback` for the pixels.
            let map_target = readback.unwrap_or(buf_b);
            let (tx, rx) = futures_channel::oneshot::channel();
            map_target.used_slice().map_async(wgpu::MapMode::Read, move |r| {
                let _ = tx.send(r);
            });
            *self.pending_readback.lock().unwrap() = Some(PendingReadback {
                buffer: map_target,
                width: image.width,
                height: image.height,
                mapped: rx,
                packed: pack_req.is_some(),
            });
            let _ = cpu_setup_ms;
            return ImageBuf { width: image.width, height: image.height, data: Vec::new() };
        }
        #[cfg(not(target_arch = "wasm32"))]
        {
            let map_target = readback.as_ref().unwrap_or(&buf_b);
            let slice = map_target.used_slice();
            let (tx, rx) = std::sync::mpsc::channel();
            slice.map_async(wgpu::MapMode::Read, move |r| {
                tx.send(r).unwrap();
            });
            self.device.poll(wgpu::Maintain::Wait);
            rx.recv().unwrap().unwrap();
            let gpu_wait_ms = t_start.elapsed().as_secs_f32() * 1000.0 - cpu_setup_ms;
            let data = slice.get_mapped_range();
            let out_f32: Vec<f32> = bytemuck::cast_slice(&data).to_vec();
            drop(data);
            map_target.unmap();

            let out = ImageBuf::from_data(image.width, image.height, f32_to_scalars(out_f32));
            tracing::debug!(
                cpu_setup_ms = format!("{cpu_setup_ms:.1}"),
                gpu_wait_ms = format!("{gpu_wait_ms:.1}"),
                readback_ms = format!(
                    "{:.1}",
                    t_start.elapsed().as_secs_f32() * 1000.0 - cpu_setup_ms - gpu_wait_ms
                ),
                "film chain timings"
            );
            out
        }
    }

    /// Get-or-compile a pipeline by shader source + binding layout. Cached by
    /// shader source pointer.
    fn cached_pipeline(
        &self,
        shader_source: &'static str,
        binding_types: &[wgpu::BufferBindingType],
    ) -> CachedPipelineRef {
        let entries: Vec<wgpu::BindGroupLayoutEntry> = binding_types
            .iter()
            .enumerate()
            .map(|(i, &ty)| wgpu::BindGroupLayoutEntry {
                binding: i as u32,
                visibility: wgpu::ShaderStages::COMPUTE,
                ty: wgpu::BindingType::Buffer {
                    ty,
                    has_dynamic_offset: false,
                    min_binding_size: None,
                },
                count: None,
            })
            .collect();
        let entries_for_compile = entries;
        let mut cache = self.pipeline_cache.lock().unwrap();
        let key = shader_source.as_ptr() as usize;
        if !cache.contains_key(&key) {
            let shader = self
                .device
                .create_shader_module(wgpu::ShaderModuleDescriptor {
                    label: Some("compute_shader"),
                    source: wgpu::ShaderSource::Wgsl(shader_source.into()),
                });
            let bind_group_layout =
                self.device
                    .create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
                        label: Some("compute_layout"),
                        entries: &entries_for_compile,
                    });
            let pipeline_layout =
                self.device
                    .create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                        label: Some("compute_pipeline_layout"),
                        bind_group_layouts: &[&bind_group_layout],
                        push_constant_ranges: &[],
                    });
            let pipeline = self
                .device
                .create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                    label: Some("compute_pipeline"),
                    layout: Some(&pipeline_layout),
                    module: &shader,
                    entry_point: Some("main"),
                    compilation_options: Default::default(),
                    cache: None,
                });
            cache.insert(
                key,
                CachedPipeline {
                    bind_group_layout,
                    pipeline,
                },
            );
        }
        // Drop the guard but the underlying Arc keeps the entries alive.
        // Return cloned handles.
        let cached = cache.get(&key).unwrap();
        CachedPipelineRef {
            pipeline: cached.pipeline.clone(),
            layout: cached.bind_group_layout.clone(),
        }
    }
}

#[cfg(feature = "wgpu-backend")]
#[derive(Clone)]
struct CachedPipelineRef {
    pipeline: wgpu::ComputePipeline,
    layout: wgpu::BindGroupLayout,
}

#[cfg(feature = "wgpu-backend")]
struct GpuBuffer {
    data: Vec<u8>,
    binding_type: wgpu::BufferBindingType,
    usage: wgpu::BufferUsages,
}

#[cfg(feature = "wgpu-backend")]
impl GpuBuffer {
    fn uniform(data: &[u8]) -> Self {
        Self {
            data: data.to_vec(),
            binding_type: wgpu::BufferBindingType::Uniform,
            usage: wgpu::BufferUsages::UNIFORM,
        }
    }
    fn storage_ro(data: &[u8]) -> Self {
        Self {
            data: data.to_vec(),
            binding_type: wgpu::BufferBindingType::Storage { read_only: true },
            usage: wgpu::BufferUsages::STORAGE,
        }
    }
    fn storage_rw(data: &[u8]) -> Self {
        Self {
            data: data.to_vec(),
            binding_type: wgpu::BufferBindingType::Storage { read_only: false },
            usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
        }
    }
}

#[cfg(feature = "wgpu-backend")]
impl ComputeBackend for WgpuBackend {
    fn colorspace_convert(&self, img: &ImageBuf, matrix: &[[f32; 3]; 3]) -> ImageBuf {
        cpu_backend::CpuBackend.colorspace_convert(img, matrix)
    }
    fn cctf_encode_srgb(&self, img: &ImageBuf) -> ImageBuf {
        cpu_backend::CpuBackend.cctf_encode_srgb(img)
    }
    fn cctf_decode_srgb(&self, img: &ImageBuf) -> ImageBuf {
        cpu_backend::CpuBackend.cctf_decode_srgb(img)
    }
    fn gaussian_blur(&self, img: &ImageBuf, sigma: f32) -> ImageBuf {
        if sigma <= 0.0 {
            return img.clone();
        }
        // For very small sigmas the FIR overhead dominates; CPU path is fine.
        // For practical halation/glare sigmas (1-40 pixels) the GPU is much faster.
        self.gaussian_blur_gpu(img, sigma)
    }
    fn gaussian_blur_multi(&self, img: &ImageBuf, sigmas: &[f32]) -> Vec<ImageBuf> {
        if sigmas.is_empty() {
            return Vec::new();
        }
        self.gaussian_blur_multi_gpu(img, sigmas)
    }
    fn table_lookup(&self, img: &ImageBuf, table_x: &[f32], table_y: &[[f32; 3]]) -> ImageBuf {
        cpu_backend::CpuBackend.table_lookup(img, table_x, table_y)
    }
    fn lut3d_interp(&self, img: &ImageBuf, lut: &Lut3D) -> ImageBuf {
        cpu_backend::CpuBackend.lut3d_interp(img, lut)
    }

    fn scan_spectral(
        &self,
        density_cmy: &ImageBuf,
        channel_density: &[[f64; 3]],
        base_density: &[f64],
        illuminant: &[f64],
        normalization: f64,
        cat: &[[f64; 3]; 3],
        xyz_to_rgb: &[[f64; 3]; 3],
    ) -> ImageBuf {
        // GPU live-preview path collapses CAT and XYZ→RGB into a single
        // matrix — small precision drop acceptable for preview, matches
        // the same trade-off as `hanatos2025_rgb_to_raw`.
        let combined: [[f64; 3]; 3] = {
            let mut out = [[0.0f64; 3]; 3];
            for i in 0..3 {
                for j in 0..3 {
                    out[i][j] = xyz_to_rgb[i][0] * cat[0][j]
                        + xyz_to_rgb[i][1] * cat[1][j]
                        + xyz_to_rgb[i][2] * cat[2][j];
                }
            }
            out
        };
        let xyz_to_rgb = &combined;
        let n_wl = channel_density.len();
        let n_pixels = density_cmy.pixel_count() as u32;

        // Pack uniform params — mat3x3 in WGSL std140 is 3 columns of vec4.
        // GPU shaders are f32-only: cast precision-preserved inputs at the shader boundary.
        #[repr(C)]
        #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
        struct Params {
            width: u32,
            height: u32,
            n_wavelengths: u32,
            normalization: f32,
            col0: [f32; 4],
            col1: [f32; 4],
            col2: [f32; 4],
            bw: [f32; 4],
        }

        let params = Params {
            width: density_cmy.width,
            height: density_cmy.height,
            n_wavelengths: n_wl as u32,
            normalization: normalization as f32,
            col0: [
                xyz_to_rgb[0][0] as f32,
                xyz_to_rgb[1][0] as f32,
                xyz_to_rgb[2][0] as f32,
                0.0,
            ],
            col1: [
                xyz_to_rgb[0][1] as f32,
                xyz_to_rgb[1][1] as f32,
                xyz_to_rgb[2][1] as f32,
                0.0,
            ],
            col2: [
                xyz_to_rgb[0][2] as f32,
                xyz_to_rgb[1][2] as f32,
                xyz_to_rgb[2][2] as f32,
                0.0,
            ],
            // Standalone scan path carries no B&W remap (the resident chain
            // is the only caller that sets it). Identity / disabled.
            // w=1: skip the shader clamp — the per-stage CPU callers
            // (glare, gamut compression, blur/unsharp) expect the
            // unclamped scan RGB, exactly like `scan_spectral_cpu` returns;
            // the final encode+clip happens at the end of the scanning stage.
            bw: [1.0, 0.0, 0.0, 1.0],
        };

        // GPU shaders are f32-only — narrow f64 inputs at the shader boundary.
        // Metal's compiler runs fast-math (no-NaN assumption), so we sanitize CPU-side:
        // any wavelength with a NaN input has its `base_density` bumped to +1000 so
        // `pow(10, -d) ≈ 0`, zeroing that wavelength's contribution exactly the same
        // way Python's `density_to_light` zeros NaN-bearing wavelengths.
        let (cd_flat, mut bd) = sanitize_spectral_inputs(channel_density, base_density, n_wl);
        let illu_f32: Vec<f32> = illuminant.iter().map(|&v| v as f32).collect();
        bd.resize(n_wl, 0.0);
        let input_f32 = scalars_to_f32(&density_cmy.data);
        let output_bytes = vec![0u8; n_pixels as usize * 3 * 4];

        let result = self.dispatch_compute(
            include_str!("../../spektrafilm-shaders/wgsl/scan_spectral.wgsl"),
            &[
                GpuBuffer::uniform(bytemuck::bytes_of(&params)),
                GpuBuffer::storage_ro(bytemuck::cast_slice(&input_f32)),
                GpuBuffer::storage_ro(bytemuck::cast_slice(&cd_flat)),
                GpuBuffer::storage_ro(bytemuck::cast_slice(&bd)),
                GpuBuffer::storage_ro(bytemuck::cast_slice(&illu_f32)),
                GpuBuffer::storage_ro(bytemuck::cast_slice(&spektrafilm_math::spectral::CMF_X)),
                GpuBuffer::storage_ro(bytemuck::cast_slice(&spektrafilm_math::spectral::CMF_Y)),
                GpuBuffer::storage_ro(bytemuck::cast_slice(&spektrafilm_math::spectral::CMF_Z)),
                GpuBuffer::storage_rw(&output_bytes),
            ],
            n_pixels,
            8, // output buffer index
        );

        ImageBuf::from_data(
            density_cmy.width,
            density_cmy.height,
            f32_to_scalars(result),
        )
    }

    fn print_spectral(
        &self,
        density_cmy: &ImageBuf,
        channel_density: &[[f64; 3]],
        base_density: &[f64],
        illuminant: &[f64],
        sensitivity: &[[f64; 3]],
        normalization_factor: f64,
        preflash: [f64; 3],
    ) -> ImageBuf {
        let n_wl = channel_density.len();
        let n_pixels = density_cmy.pixel_count() as u32;

        #[repr(C)]
        #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
        struct Params {
            width: u32,
            height: u32,
            n_wavelengths: u32,
            normalization_factor: f32,
            preflash: [f32; 3],
            _pad: f32,
        }

        let params = Params {
            width: density_cmy.width,
            height: density_cmy.height,
            n_wavelengths: n_wl as u32,
            normalization_factor: normalization_factor as f32,
            preflash: [preflash[0] as f32, preflash[1] as f32, preflash[2] as f32],
            _pad: 0.0,
        };

        // GPU shaders are f32-only — narrow f64 inputs at the shader boundary.
        // See `sanitize_spectral_inputs` for the NaN-handling story (Metal fast-math).
        let (cd_flat, mut bd) = sanitize_spectral_inputs(channel_density, base_density, n_wl);
        let sens_flat: Vec<f32> = sensitivity
            .iter()
            .flat_map(|r| r.iter().map(|&v| if v.is_nan() { 0.0 } else { v as f32 }))
            .collect();
        bd.resize(n_wl, 0.0);
        let illu_f32: Vec<f32> = illuminant.iter().map(|&v| v as f32).collect();
        let input_f32 = scalars_to_f32(&density_cmy.data);
        let output_bytes = vec![0u8; n_pixels as usize * 3 * 4];

        let result = self.dispatch_compute(
            include_str!("../../spektrafilm-shaders/wgsl/print_spectral.wgsl"),
            &[
                GpuBuffer::uniform(bytemuck::bytes_of(&params)),
                GpuBuffer::storage_ro(bytemuck::cast_slice(&input_f32)),
                GpuBuffer::storage_ro(bytemuck::cast_slice(&cd_flat)),
                GpuBuffer::storage_ro(bytemuck::cast_slice(&bd)),
                GpuBuffer::storage_ro(bytemuck::cast_slice(&illu_f32)),
                GpuBuffer::storage_ro(bytemuck::cast_slice(&sens_flat)),
                GpuBuffer::storage_rw(&output_bytes),
            ],
            n_pixels,
            6, // output buffer index
        );

        ImageBuf::from_data(
            density_cmy.width,
            density_cmy.height,
            f32_to_scalars(result),
        )
    }

    fn hanatos2025_rgb_to_raw(
        &self,
        image: &ImageBuf,
        tc_lut: &spektrafilm_math::spectral::TcLut,
        color_space: &str,
        ref_illuminant: &[f32],
        cat16: bool,
    ) -> ImageBuf {
        // GPU live-preview path collapses the two-step CAT02 adaptation
        // into a single matmul — small visible-spectrum precision drop
        // that's acceptable for preview. The CPU path keeps the two-step
        // for export bit-parity with Python.
        let rgb_to_adapted_xyz = spektrafilm_math::spectral::build_rgb_to_adapted_xyz(
            color_space,
            ref_illuminant,
            cat16,
        );
        let rgb_to_adapted_xyz = &rgb_to_adapted_xyz;
        let n_pixels = image.pixel_count() as u32;
        let lut_size = tc_lut.size as u32;

        // Pack uniform: mat3x3 in std140 = 3 vec4 columns. f32 only on GPU.
        // WGSL columns are read as columns of the matrix; storing row-major as
        // [col[0], col[1], col[2]] where col[j][i] = mat[i][j].
        #[repr(C)]
        #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
        struct Params {
            width: u32,
            height: u32,
            lut_size: u32,
            _pad: u32,
            col0: [f32; 4],
            col1: [f32; 4],
            col2: [f32; 4],
        }

        let m = rgb_to_adapted_xyz;
        let params = Params {
            width: image.width,
            height: image.height,
            lut_size,
            _pad: 0,
            col0: [m[0][0] as f32, m[1][0] as f32, m[2][0] as f32, 0.0],
            col1: [m[0][1] as f32, m[1][1] as f32, m[2][1] as f32, 0.0],
            col2: [m[0][2] as f32, m[1][2] as f32, m[2][2] as f32, 0.0],
        };

        // TC LUT data is f64 on disk; narrow to f32 at the GPU boundary.
        let tc_lut_f32: Vec<f32> = tc_lut.data.iter().map(|&v| v as f32).collect();
        let input_f32 = scalars_to_f32(&image.data);
        let output_bytes = vec![0u8; n_pixels as usize * 3 * 4];

        let result = self.dispatch_compute(
            include_str!("../../spektrafilm-shaders/wgsl/hanatos2025_rgb_to_raw.wgsl"),
            &[
                GpuBuffer::uniform(bytemuck::bytes_of(&params)),
                GpuBuffer::storage_ro(bytemuck::cast_slice(&input_f32)),
                GpuBuffer::storage_ro(bytemuck::cast_slice(&tc_lut_f32)),
                GpuBuffer::storage_rw(&output_bytes),
            ],
            n_pixels,
            3, // output buffer index
        );

        ImageBuf::from_data(image.width, image.height, f32_to_scalars(result))
    }

    fn density_curve_interp(
        &self,
        log_raw: &ImageBuf,
        log_exposure: &[f64],
        density_curves: &[[f64; 3]],
        gamma_factor: f64,
    ) -> ImageBuf {
        let n_pixels = log_raw.pixel_count() as u32;
        let k = log_exposure.len() as u32;

        #[repr(C)]
        #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
        struct Params {
            width: u32,
            height: u32,
            k: u32,
            uniform_grid: u32,
            gamma_inv: [f32; 3],
            _pad: f32,
        }
        // Detect uniformly-spaced log_exposure (typical case) to use the fast path.
        let uniform = is_uniform(log_exposure);
        let gamma_inv = if gamma_factor.abs() > 1e-12 {
            (1.0 / gamma_factor) as f32
        } else {
            1.0
        };
        let params = Params {
            width: log_raw.width,
            height: log_raw.height,
            k,
            uniform_grid: if uniform { 1 } else { 0 },
            gamma_inv: [gamma_inv; 3],
            _pad: 0.0,
        };

        let log_exp_f32: Vec<f32> = log_exposure.iter().map(|&v| v as f32).collect();
        let curves_f32: Vec<f32> = density_curves
            .iter()
            .flat_map(|r| r.iter().map(|&v| if v.is_nan() { 0.0 } else { v as f32 }))
            .collect();
        let input_f32 = scalars_to_f32(&log_raw.data);
        let output_bytes = vec![0u8; n_pixels as usize * 3 * 4];

        let result = self.dispatch_compute(
            include_str!("../../spektrafilm-shaders/wgsl/density_curve_interp.wgsl"),
            &[
                GpuBuffer::uniform(bytemuck::bytes_of(&params)),
                GpuBuffer::storage_ro(bytemuck::cast_slice(&input_f32)),
                GpuBuffer::storage_ro(bytemuck::cast_slice(&log_exp_f32)),
                GpuBuffer::storage_ro(bytemuck::cast_slice(&curves_f32)),
                GpuBuffer::storage_rw(&output_bytes),
            ],
            n_pixels,
            4, // output buffer index
        );

        ImageBuf::from_data(log_raw.width, log_raw.height, f32_to_scalars(result))
    }

    fn try_run_film_chain(&self, params: &crate::FilmChainParams<'_>) -> Option<ImageBuf> {
        Some(self.run_film_chain(params))
    }

    fn resident_chain_applies_post_scan(&self) -> bool {
        true
    }

    fn is_gpu(&self) -> bool {
        true
    }

    fn name(&self) -> &str {
        "wgpu (GPU)"
    }
}

/// Pre-built halation passes — owns the kernel, params and scratch buffers and the bind groups so they live long enough for
/// the encoder. The CPU equivalent is `spektrafilm_model::diffusion::apply_halation_um`. All passes work on the resident
/// image (`buf_b`, the raw exposure), in place:
/// - scatter (when its blurs are wider than IDENTITY_BLUR_SIGMA): the core blur into `buf_c`, then the tail blur mixed with it
///   back into buf_b as its vertical pass goes (scatter_mix_v.wgsl);
/// - halation: the thresholded light (in `buf_c` too) blurred once per bounce and added onto buf_b at a_tot[c] x the bounce's
///   decay weight (a `SmoothField`: on a shrunk copy when the bounces are wide, as at the 2000 px preview), then the
///   optional renormalisation. The CPU accumulates the bounces and adds them once: the same sum, in another order.
#[cfg(feature = "wgpu-backend")]
struct HalationState {
    scatter: Option<ScatterJobs>,
    /// The bounces: threshold, the blurs added onto buf_b, the renormalisation. None without bounces.
    bounces: Option<(DispatchJob, SmoothField, Option<DispatchJob>)>,
    blur_pipe_h: CachedPipelineRef,
    blur_pipe_v: CachedPipelineRef,
}

/// The halation scatter: the core blur → buf_c; the tail blur, whose vertical pass (`mix_pipe`) mixes it with the core → buf_b.
#[cfg(feature = "wgpu-backend")]
struct ScatterJobs {
    narrow: BlurJob,
    wide: BlurJob,
    mix_pipe: CachedPipelineRef,
}

#[cfg(feature = "wgpu-backend")]
struct BlurJob {
    _kernel_buf: wgpu::Buffer,
    _params_buf: wgpu::Buffer,
    bg_h: wgpu::BindGroup,
    bg_v: wgpu::BindGroup,
}

#[cfg(feature = "wgpu-backend")]
struct DispatchJob {
    _params_buf: wgpu::Buffer,
    pipeline: CachedPipelineRef,
    bg: wgpu::BindGroup,
}

#[cfg(feature = "wgpu-backend")]
fn build_halation_state(
    device: &wgpu::Device,
    hp: &crate::HalationGpuParams,
    width: u32,
    height: u32,
    buf_a: &wgpu::Buffer,
    buf_b: &wgpu::Buffer,
    buf_c: &wgpu::Buffer,
    backend: &WgpuBackend,
) -> HalationState {
    let n_pixels = (width as usize) * (height as usize);

    let uniform = |label: &str, bytes: &[u8]| {
        device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
            label: Some(label),
            contents: bytes,
            usage: wgpu::BufferUsages::UNIFORM,
        })
    };
    let bind = |label: &str, pipe: &CachedPipelineRef, bufs: &[&wgpu::Buffer]| {
        let entries: Vec<wgpu::BindGroupEntry> = bufs
            .iter()
            .enumerate()
            .map(|(i, b)| wgpu::BindGroupEntry { binding: i as u32, resource: b.as_entire_binding() })
            .collect();
        device.create_bind_group_t(&wgpu::BindGroupDescriptor { label: Some(label), layout: &pipe.layout, entries: &entries })
    };

    let blur_layout = &[
        wgpu::BufferBindingType::Uniform,
        wgpu::BufferBindingType::Storage { read_only: true },
        wgpu::BufferBindingType::Storage { read_only: true },
        wgpu::BufferBindingType::Storage { read_only: false },
    ];
    let blur_pipe_h = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_h.wgsl"),
        blur_layout,
    );
    let blur_pipe_v = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_v.wgsl"),
        blur_layout,
    );

    let w = hp.scatter_wide;
    // An H/V blur job of buf_b, using buf_a (the freed RGB input) as the H pass's output; the V pass is `pipe_v` on `outs`: its
    // output, after the core blur when it mixes with it. `wide` (the mix's weights) is read by that one only.
    let make_blur_job = |sigma: f32, pipe_v: &CachedPipelineRef, outs: &[&wgpu::Buffer], label: &str| -> BlurJob {
        let sigma = sigma.max(0.01);
        let radius = fir_blur_radius(sigma);
        let two_sigma_sq = 2.0 * (sigma as f64) * (sigma as f64);
        let kernel: Vec<f64> = (-(radius as i32)..=radius as i32).map(|x| (-(x * x) as f64 / two_sigma_sq).exp()).collect();
        let sum: f64 = kernel.iter().sum();
        let kernel_f32: Vec<f32> = kernel.into_iter().map(|v| (v / sum) as f32).collect();
        let kernel_buf = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
            label: Some(&format!("halation_blur_kernel_{label}")),
            contents: bytemuck::cast_slice(&kernel_f32),
            usage: wgpu::BufferUsages::STORAGE,
        });
        #[repr(C)]
        #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
        struct BlurParams {
            width: u32,
            height: u32,
            radius: u32,
            _pad: u32,
            wide: [f32; 4],
        }
        let params_buf = uniform(
            &format!("halation_blur_params_{label}"),
            bytemuck::bytes_of(&BlurParams { width, height, radius, _pad: 0, wide: [w[0], w[1], w[2], 0.0] }),
        );
        let bg_h = bind(&format!("halation_blur_h_{label}"), &blur_pipe_h, &[&params_buf, buf_b, &kernel_buf, buf_a]);
        let bg_v = bind(&format!("halation_blur_v_{label}"), pipe_v, &[&[&params_buf, buf_a, &kernel_buf], outs].concat());
        BlurJob { _kernel_buf: kernel_buf, _params_buf: params_buf, bg_h, bg_v }
    };

    // ── Scatter: result = (1-w)*narrow + w*wide per channel; skipped when the wide blur leaves the image as it is.
    let scatter = (!blur_is_identity(hp.scatter_px[1])).then(|| {
        let mix_pipe = backend.cached_pipeline(
            include_str!("../../spektrafilm-shaders/wgsl/scatter_mix_v.wgsl"),
            &[
                wgpu::BufferBindingType::Uniform,
                wgpu::BufferBindingType::Storage { read_only: true },
                wgpu::BufferBindingType::Storage { read_only: true },
                wgpu::BufferBindingType::Storage { read_only: true },
                wgpu::BufferBindingType::Storage { read_only: false },
            ],
        );
        ScatterJobs {
            narrow: make_blur_job(hp.scatter_px[0], &blur_pipe_v, &[buf_c], "scatter_narrow"),
            wide: make_blur_job(hp.scatter_px[1], &mix_pipe, &[buf_c, buf_b], "scatter_wide"),
            mix_pipe,
        }
    });

    // ── Halation bounces: bounce k blurs the thresholded light at σ_k = σ_1·√(k+1), weighted by the normalised decay.
    let n = hp.halation_n_bounces as usize;
    let decay: Vec<f32> = (0..n).map(|k| hp.halation_bounce_decay.powi(k as i32)).collect();
    let decay_sum: f32 = decay.iter().sum();
    let bounces = (n > 0 && hp.halation_a_tot != [0.0; 3]).then(|| {
        // Threshold pass: buf_b → buf_c, src = E * smoothstep(lo, hi, E). Only this light feeds the halation blurs (CPU:
        // `halation_source`).
        let thr_pipe = backend.cached_pipeline(
            include_str!("../../spektrafilm-shaders/wgsl/halation_threshold.wgsl"),
            &[
                wgpu::BufferBindingType::Uniform,
                wgpu::BufferBindingType::Storage { read_only: true },
                wgpu::BufferBindingType::Storage { read_only: false },
            ],
        );
        let (thr_lo, thr_hi) = spektrafilm_math::halation_knee::halation_threshold_bounds(hp.halation_threshold_ev);
        #[repr(C)]
        #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
        struct ThresholdParams {
            n_pixels: u32,
            _pad: [u32; 3],
            bounds: [f32; 4],
        }
        let thr_params = uniform(
            "halation_threshold_params",
            bytemuck::bytes_of(&ThresholdParams { n_pixels: n_pixels as u32, _pad: [0; 3], bounds: [thr_lo, thr_hi, 0.0, 0.0] }),
        );
        let thr_bg = bind("halation_threshold_bg", &thr_pipe, &[&thr_params, buf_b, buf_c]);
        let threshold = DispatchJob { _params_buf: thr_params, pipeline: thr_pipe, bg: thr_bg };

        // result[c] += a_tot[c] · Σ_k w_k · G(σ_k) ∗ src: per channel, because halation_strength varies dramatically across
        // channels (Portra zeros out blue entirely).
        let w = |k: usize| if decay_sum > 0.0 { decay[k] / decay_sum } else { decay[k] };
        let comps: Vec<(f32, [f32; 3])> = (0..n)
            .map(|k| (hp.halation_first_sigma_px * ((k as f32) + 1.0).sqrt(), hp.halation_a_tot.map(|a| a * w(k))))
            .collect();
        let field = build_smooth_field(device, backend, "halation", &comps, buf_c, buf_a, buf_b, width, height);

        // Per-channel renormalize: `result[c] /= 1 + a_tot[c]`, with the pre-computed inverse factor in `inv_factor.xyz`.
        let renormalize = hp.halation_renormalize.then(|| {
            let pipeline = backend.cached_pipeline(
                include_str!("../../spektrafilm-shaders/wgsl/halation_renormalize.wgsl"),
                &[wgpu::BufferBindingType::Uniform, wgpu::BufferBindingType::Storage { read_only: false }],
            );
            #[repr(C)]
            #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
            struct RenormParams {
                n_pixels: u32,
                _pad: u32,
                // f32x4: .xyz used, .w padding to align next vec4. Two u32 header fields above push this to offset 16,
                // matching the WGSL std140 layout.
                _gap: [u32; 2],
                inv_factor: [f32; 4],
            }
            let a = hp.halation_a_tot;
            let params = uniform(
                "halation_renorm_params",
                bytemuck::bytes_of(&RenormParams {
                    n_pixels: n_pixels as u32,
                    _pad: 0,
                    _gap: [0, 0],
                    inv_factor: [1.0 / (1.0 + a[0]), 1.0 / (1.0 + a[1]), 1.0 / (1.0 + a[2]), 0.0],
                }),
            );
            let bg = bind("halation_renorm_bg", &pipeline, &[&params, buf_b]);
            DispatchJob { _params_buf: params, pipeline, bg }
        });
        (threshold, field, renormalize)
    });

    HalationState { scatter, bounces, blur_pipe_h, blur_pipe_v }
}

#[cfg(feature = "wgpu-backend")]
impl HalationState {
    fn encode_passes(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        n_pixels: u32,
        workgroup_size: u32,
        wg_xy: (u32, u32),
    ) {
        let dispatch_blur = |enc: &mut wgpu::CommandEncoder, job: &BlurJob, pipe_v: &CachedPipelineRef| {
            for (pipe, bg) in [(&self.blur_pipe_h, &job.bg_h), (pipe_v, &job.bg_v)] {
                let mut pass = enc.begin_compute_pass(&wgpu::ComputePassDescriptor {
                    label: Some("halation_blur"),
                    timestamp_writes: None,
                });
                pass.set_pipeline(&pipe.pipeline);
                pass.set_bind_group(0, bg, &[]);
                pass.dispatch_workgroups(wg_xy.0, wg_xy.1, 1);
            }
        };
        let dispatch_linear = |enc: &mut wgpu::CommandEncoder, job: &DispatchJob| {
            let mut pass = enc.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some("halation_linear"),
                timestamp_writes: None,
            });
            pass.set_pipeline(&job.pipeline.pipeline);
            pass.set_bind_group(0, &job.bg, &[]);
            pass.dispatch_workgroups(n_pixels.div_ceil(workgroup_size), 1, 1);
        };

        if let Some(s) = &self.scatter {
            dispatch_blur(encoder, &s.narrow, &self.blur_pipe_v);
            dispatch_blur(encoder, &s.wide, &s.mix_pipe);
        }
        if let Some((threshold, field, renormalize)) = &self.bounces {
            dispatch_linear(encoder, threshold);
            field.encode_passes(encoder);
            if let Some(rn) = renormalize {
                dispatch_linear(encoder, rn);
            }
        }
    }
}

/// `downsample_area.wgsl`'s params.
#[cfg(feature = "wgpu-backend")]
#[repr(C)]
#[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
struct DownParams {
    in_w: u32,
    in_h: u32,
    out_w: u32,
    out_h: u32,
    factor: u32,
    _p0: u32,
    _p1: u32,
    _p2: u32,
}

/// `upsample_bilinear.wgsl`'s params; `add` 1: the upsampled value is added to the output instead of written.
#[cfg(feature = "wgpu-backend")]
#[repr(C)]
#[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
struct UpParams {
    in_w: u32,
    in_h: u32,
    out_w: u32,
    out_h: u32,
    inv_factor: f32,
    add: u32,
    _p1: u32,
    _p2: u32,
}

/// A 16×16-workgroup compute pass that writes an `out_w × out_h` image
/// (downsample / upsample).
#[cfg(feature = "wgpu-backend")]
struct GridJob {
    pipeline: CachedPipelineRef,
    bg: wgpu::BindGroup,
    out_w: u32,
    out_h: u32,
}

/// Pre-built camera diffusion-filter passes for the resident chain. Operates
/// on `buf_b` (raw film exposure, after hanatos / before halation):
/// downsample buf_b → small, blur the small image at each Gaussian component
/// accumulating per-channel, upsample the scattered field, then mix
/// `buf_b = (1-p_s)·buf_b + p_s·scattered`. Owns all scratch buffers so they
/// outlive the encoder. CPU equivalent: `apply_diffusion_filter_blur`.
#[cfg(feature = "wgpu-backend")]
struct DiffusionState {
    small_w: u32,
    small_h: u32,
    n_full: u32,
    n_small: u32,
    // Owned buffers (keepalive for the bind groups + clear/copy targets).
    _small_in: wgpu::Buffer,
    _small_mid: wgpu::Buffer,
    _small_out: wgpu::Buffer,
    small_acc: wgpu::Buffer,
    _upsampled: wgpu::Buffer,
    buf_mix: wgpu::Buffer,
    blur_pipe_h: CachedPipelineRef,
    blur_pipe_v: CachedPipelineRef,
    downsample: GridJob,
    blur_jobs: Vec<BlurJob>,
    accumulate: Vec<DispatchJob>,
    upsample: GridJob,
    mix1: DispatchJob,
    mix2: DispatchJob,
}

#[cfg(feature = "wgpu-backend")]
fn build_diffusion_state(
    device: &wgpu::Device,
    plan: &crate::DiffusionGpuPlan,
    width: u32,
    height: u32,
    buf_b: &wgpu::Buffer,
    backend: &WgpuBackend,
) -> DiffusionState {
    let small_w = plan.small_w;
    let small_h = plan.small_h;
    let n_full = (width as usize) * (height as usize);
    let n_small = (small_w as usize) * (small_h as usize);
    let full_bytes = (n_full * 3 * 4) as u64;
    let small_bytes = (n_small * 3 * 4) as u64;

    let mk = |label: &str, bytes: u64| {
        device.create_buffer_t(&wgpu::BufferDescriptor {
            label: Some(label),
            size: bytes,
            usage: wgpu::BufferUsages::STORAGE
                | wgpu::BufferUsages::COPY_DST
                | wgpu::BufferUsages::COPY_SRC,
            mapped_at_creation: false,
        })
    };
    let small_in = mk("diff_small_in", small_bytes);
    let small_mid = mk("diff_small_mid", small_bytes);
    let small_out = mk("diff_small_out", small_bytes);
    let small_acc = mk("diff_small_acc", small_bytes);
    let upsampled = mk("diff_upsampled", full_bytes);
    let buf_mix = mk("diff_mix", full_bytes);

    // ── Downsample buf_b → small_in ───────────────────────────────────
    let grid_layout = &[
        wgpu::BufferBindingType::Uniform,
        wgpu::BufferBindingType::Storage { read_only: true },
        wgpu::BufferBindingType::Storage { read_only: false },
    ];
    let down_pipe = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/downsample_area.wgsl"),
        grid_layout,
    );
    let down_params = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
        label: Some("diff_down_params"),
        contents: bytemuck::bytes_of(&DownParams {
            in_w: width,
            in_h: height,
            out_w: small_w,
            out_h: small_h,
            factor: plan.d,
            _p0: 0,
            _p1: 0,
            _p2: 0,
        }),
        usage: wgpu::BufferUsages::UNIFORM,
    });
    let down_bg = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
        label: Some("diff_down_bg"),
        layout: &down_pipe.layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: down_params.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: buf_b.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 2,
                resource: small_in.as_entire_binding(),
            },
        ],
    });
    let downsample = GridJob {
        pipeline: down_pipe,
        bg: down_bg,
        out_w: small_w,
        out_h: small_h,
    };

    // ── Per-component blurs (small_in → small_out via small_mid) ──────
    let blur_layout = &[
        wgpu::BufferBindingType::Uniform,
        wgpu::BufferBindingType::Storage { read_only: true },
        wgpu::BufferBindingType::Storage { read_only: true },
        wgpu::BufferBindingType::Storage { read_only: false },
    ];
    let blur_pipe_h = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_h.wgsl"),
        blur_layout,
    );
    let blur_pipe_v = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_v.wgsl"),
        blur_layout,
    );
    #[repr(C)]
    #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
    struct BlurParams {
        width: u32,
        height: u32,
        radius: u32,
        _pad: u32,
    }
    let add_pc_pipe = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/add_scaled_per_channel.wgsl"),
        &[
            wgpu::BufferBindingType::Uniform,
            wgpu::BufferBindingType::Storage { read_only: true },
            wgpu::BufferBindingType::Storage { read_only: false },
        ],
    );
    #[repr(C)]
    #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
    struct AddPcParams {
        n_pixels: u32,
        _p0: u32,
        _p1: u32,
        _p2: u32,
        scale: [f32; 4],
    }

    let mut blur_jobs = Vec::with_capacity(plan.sigmas.len());
    let mut accumulate = Vec::with_capacity(plan.sigmas.len());
    for (i, (&sigma, coeff)) in plan.sigmas.iter().zip(plan.coeffs.iter()).enumerate() {
        let sigma = sigma.max(0.01);
        let radius = fir_blur_radius(sigma);
        let kernel_size = (2 * radius + 1) as usize;
        let two_sigma_sq = 2.0 * (sigma as f64) * (sigma as f64);
        let r_i32 = radius as i32;
        let mut kernel = Vec::with_capacity(kernel_size);
        for k in 0..kernel_size {
            let x = (k as i32 - r_i32) as f64;
            kernel.push((-x * x / two_sigma_sq).exp());
        }
        let ksum: f64 = kernel.iter().sum();
        let kernel_f32: Vec<f32> = kernel.into_iter().map(|v| (v / ksum) as f32).collect();
        let kernel_buf = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
            label: Some(&format!("diff_kernel_{i}")),
            contents: bytemuck::cast_slice(&kernel_f32),
            usage: wgpu::BufferUsages::STORAGE,
        });
        let bp = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
            label: Some(&format!("diff_blur_params_{i}")),
            contents: bytemuck::bytes_of(&BlurParams {
                width: small_w,
                height: small_h,
                radius,
                _pad: 0,
            }),
            usage: wgpu::BufferUsages::UNIFORM,
        });
        let bg_h = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
            label: Some(&format!("diff_blur_h_{i}")),
            layout: &blur_pipe_h.layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: bp.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: small_in.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: kernel_buf.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 3,
                    resource: small_mid.as_entire_binding(),
                },
            ],
        });
        let bg_v = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
            label: Some(&format!("diff_blur_v_{i}")),
            layout: &blur_pipe_v.layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: bp.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: small_mid.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: kernel_buf.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 3,
                    resource: small_out.as_entire_binding(),
                },
            ],
        });
        blur_jobs.push(BlurJob {
            _kernel_buf: kernel_buf,
            _params_buf: bp,
            bg_h,
            bg_v,
        });

        // Accumulate small_out (per-channel coeff) → small_acc.
        let ap = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
            label: Some(&format!("diff_acc_params_{i}")),
            contents: bytemuck::bytes_of(&AddPcParams {
                n_pixels: n_small as u32,
                _p0: 0,
                _p1: 0,
                _p2: 0,
                scale: [coeff[0], coeff[1], coeff[2], 0.0],
            }),
            usage: wgpu::BufferUsages::UNIFORM,
        });
        let abg = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
            label: Some(&format!("diff_acc_bg_{i}")),
            layout: &add_pc_pipe.layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: ap.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: small_out.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: small_acc.as_entire_binding(),
                },
            ],
        });
        accumulate.push(DispatchJob {
            _params_buf: ap,
            pipeline: add_pc_pipe.clone(),
            bg: abg,
        });
    }

    // ── Upsample small_acc → upsampled (full res) ────────────────────
    let up_pipe = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/upsample_bilinear.wgsl"),
        grid_layout,
    );
    let up_params = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
        label: Some("diff_up_params"),
        contents: bytemuck::bytes_of(&UpParams {
            in_w: small_w,
            in_h: small_h,
            out_w: width,
            out_h: height,
            inv_factor: 1.0 / plan.d as f32,
            add: 0,
            _p1: 0,
            _p2: 0,
        }),
        usage: wgpu::BufferUsages::UNIFORM,
    });
    let up_bg = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
        label: Some("diff_up_bg"),
        layout: &up_pipe.layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: up_params.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: small_acc.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 2,
                resource: upsampled.as_entire_binding(),
            },
        ],
    });
    let upsample = GridJob {
        pipeline: up_pipe,
        bg: up_bg,
        out_w: width,
        out_h: height,
    };

    // ── Mix: buf_mix = (1-p_s)*buf_b + p_s*upsampled (then copied to buf_b)
    let add_pipe = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/add_scaled.wgsl"),
        &[
            wgpu::BufferBindingType::Uniform,
            wgpu::BufferBindingType::Storage { read_only: true },
            wgpu::BufferBindingType::Storage { read_only: false },
        ],
    );
    #[repr(C)]
    #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
    struct AddScaledParams {
        n_pixels: u32,
        scale: f32,
        clear_first: u32,
        _pad: u32,
    }
    let mk_add = |label: &str, src: &wgpu::Buffer, scale: f32, clear: u32| -> DispatchJob {
        let pb = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
            label: Some(label),
            contents: bytemuck::bytes_of(&AddScaledParams {
                n_pixels: n_full as u32,
                scale,
                clear_first: clear,
                _pad: 0,
            }),
            usage: wgpu::BufferUsages::UNIFORM,
        });
        let bg = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
            label: Some(label),
            layout: &add_pipe.layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: pb.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: src.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: buf_mix.as_entire_binding(),
                },
            ],
        });
        DispatchJob {
            _params_buf: pb,
            pipeline: add_pipe.clone(),
            bg,
        }
    };
    let mix1 = mk_add("diff_mix1", buf_b, 1.0 - plan.p_s, 1);
    let mix2 = mk_add("diff_mix2", &upsampled, plan.p_s, 0);

    DiffusionState {
        small_w,
        small_h,
        n_full: n_full as u32,
        n_small: n_small as u32,
        _small_in: small_in,
        _small_mid: small_mid,
        _small_out: small_out,
        small_acc,
        _upsampled: upsampled,
        buf_mix,
        blur_pipe_h,
        blur_pipe_v,
        downsample,
        blur_jobs,
        accumulate,
        upsample,
        mix1,
        mix2,
    }
}

#[cfg(feature = "wgpu-backend")]
impl DiffusionState {
    /// Encode the diffusion onto `buf_b` (in place: result copied back).
    fn encode_passes(&self, encoder: &mut wgpu::CommandEncoder, buf_b: &wgpu::Buffer) {
        let grid = |g: &GridJob, enc: &mut wgpu::CommandEncoder| {
            let mut pass = enc.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some("diff_grid"),
                timestamp_writes: None,
            });
            pass.set_pipeline(&g.pipeline.pipeline);
            pass.set_bind_group(0, &g.bg, &[]);
            pass.dispatch_workgroups(g.out_w.div_ceil(16), g.out_h.div_ceil(16), 1);
        };
        let blur_small = |job: &BlurJob, enc: &mut wgpu::CommandEncoder| {
            let wg = (self.small_w.div_ceil(16), self.small_h.div_ceil(16));
            {
                let mut pass = enc.begin_compute_pass(&wgpu::ComputePassDescriptor {
                    label: Some("diff_blur_h"),
                    timestamp_writes: None,
                });
                pass.set_pipeline(&self.blur_pipe_h.pipeline);
                pass.set_bind_group(0, &job.bg_h, &[]);
                pass.dispatch_workgroups(wg.0, wg.1, 1);
            }
            {
                let mut pass = enc.begin_compute_pass(&wgpu::ComputePassDescriptor {
                    label: Some("diff_blur_v"),
                    timestamp_writes: None,
                });
                pass.set_pipeline(&self.blur_pipe_v.pipeline);
                pass.set_bind_group(0, &job.bg_v, &[]);
                pass.dispatch_workgroups(wg.0, wg.1, 1);
            }
        };
        let linear = |job: &DispatchJob, n: u32, enc: &mut wgpu::CommandEncoder| {
            let mut pass = enc.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some("diff_linear"),
                timestamp_writes: None,
            });
            pass.set_pipeline(&job.pipeline.pipeline);
            pass.set_bind_group(0, &job.bg, &[]);
            pass.dispatch_workgroups(n.div_ceil(WG_1D), 1, 1);
        };

        // Zero the accumulator (add_scaled_per_channel has no clear).
        encoder.clear_buffer(&self.small_acc, 0, None);
        grid(&self.downsample, encoder);
        for (b, a) in self.blur_jobs.iter().zip(self.accumulate.iter()) {
            blur_small(b, encoder);
            linear(a, self.n_small, encoder);
        }
        grid(&self.upsample, encoder);
        linear(&self.mix1, self.n_full, encoder);
        linear(&self.mix2, self.n_full, encoder);
        encoder.copy_buffer_to_buffer(&self.buf_mix, 0, buf_b, 0, (self.n_full as u64) * 3 * 4);
    }
}

/// A sum of Gaussian blurs of `src` added into `dst`: dst[c] += Σ_k scale_k[c] · G(σ_k) ∗ src[c]. For fields whose detail
/// is all low-frequency (the halation bounces, the DIR tail): blurred on a copy shrunk `factor` times (`smooth_factor` of
/// the narrowest σ, each σ narrowed by `shrunk_sigma`), accumulated there and upsampled back onto `dst` in one pass; at
/// factor 1 (a narrow σ, e.g. the reduced preview's halation) each blur adds straight into `dst` at full size.
/// The shrunk copies live in `mid` (the copy, then its accumulator after it) and, once it has been shrunk, in `src`: both are
/// spent afterwards.
#[cfg(feature = "wgpu-backend")]
struct SmoothField {
    small_w: u32,
    small_h: u32,
    /// Shrunk: the downsample, its accumulator (cleared each frame: buffer, offset, bytes) and the upsample-add. None at factor 1.
    shrink: Option<(GridJob, (wgpu::Buffer, u64, u64), GridJob)>,
    blurs: Vec<BlurJob>,
    blur_pipe_h: CachedPipelineRef,
    blur_pipe_v: CachedPipelineRef,
    _owned: Vec<wgpu::Buffer>,
}

/// `comps`: (σ px at full size, per-channel scale) of each blur. `mid`: a full-size scratch of `chain_buf_bytes` (the H pass's
/// output at factor 1, two shrunk images otherwise).
#[cfg(feature = "wgpu-backend")]
#[allow(clippy::too_many_arguments)]
fn build_smooth_field(
    device: &wgpu::Device,
    backend: &WgpuBackend,
    label: &str,
    comps: &[(f32, [f32; 3])],
    src: &wgpu::Buffer,
    mid: &wgpu::Buffer,
    dst: &wgpu::Buffer,
    width: u32,
    height: u32,
) -> SmoothField {
    let (blur_pipe_h, blur_pipe_v) = blur_add_pipes(backend);
    let f = smooth_factor(comps.iter().map(|c| c.0).fold(f32::INFINITY, f32::min));
    let blur = |sigma: f32, scale: [f32; 3], src: wgpu::BindingResource<'_>, mid: wgpu::BindingResource<'_>, dst: wgpu::BindingResource<'_>, w: u32, h: u32| {
        let s = shrunk_sigma(sigma, f);
        blur_add_job(device, &blur_pipe_h, &blur_pipe_v, s, scale, src, mid, dst, w, h)
    };
    if f == 1 {
        let blurs = comps.iter().map(|&(s, k)| blur(s, k, src.as_entire_binding(), mid.as_entire_binding(), dst.as_entire_binding(), width, height)).collect();
        return SmoothField { small_w: width, small_h: height, shrink: None, blurs, blur_pipe_h, blur_pipe_v, _owned: Vec::new() };
    }
    let (small_w, small_h) = (width.div_ceil(f), height.div_ceil(f));
    let bytes = small_w as u64 * small_h as u64 * 12;
    // The accumulator from the buffer's middle on, not just after the copy: the bindings then stay the same whatever the frame's
    // size (export tiles). A frame a few pixels wide may have no room there (`chain_buf_bytes`).
    let middle = backend.binding_offset(mid.size() / 2);
    let acc_at = if middle >= bytes && middle + bytes <= mid.size() { middle } else { backend.binding_offset(bytes) };
    let part = |buffer, from: u64, to: u64| wgpu::BindingResource::Buffer(wgpu::BufferBinding { buffer, offset: from, size: wgpu::BufferSize::new(to - from) });
    // A dispatch may not read and write the same buffer, even at different places: each step goes from one of the two to the other
    // (src → mid, the H pass mid → src, the V pass src → mid, the upsample mid → dst).
    let (small_in, small_mid, small_acc) = (part(mid, 0, acc_at), src.as_entire_binding(), part(mid, acc_at, mid.size()));
    let grid_layout = &[
        wgpu::BufferBindingType::Uniform,
        wgpu::BufferBindingType::Storage { read_only: true },
        wgpu::BufferBindingType::Storage { read_only: false },
    ];
    let grid = |shader: &'static str, params: &[u8], input: wgpu::BindingResource<'_>, output: wgpu::BindingResource<'_>, out_w: u32, out_h: u32| {
        let pipeline = backend.cached_pipeline(shader, grid_layout);
        let pb = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
            label: Some(label),
            contents: params,
            usage: wgpu::BufferUsages::UNIFORM,
        });
        let bg = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
            label: Some(label),
            layout: &pipeline.layout,
            entries: &[
                wgpu::BindGroupEntry { binding: 0, resource: pb.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 1, resource: input },
                wgpu::BindGroupEntry { binding: 2, resource: output },
            ],
        });
        (GridJob { pipeline, bg, out_w, out_h }, pb)
    };
    let (down, down_pb) = grid(
        include_str!("../../spektrafilm-shaders/wgsl/downsample_area.wgsl"),
        bytemuck::bytes_of(&DownParams { in_w: width, in_h: height, out_w: small_w, out_h: small_h, factor: f, _p0: 0, _p1: 0, _p2: 0 }),
        src.as_entire_binding(),
        small_in.clone(),
        small_w,
        small_h,
    );
    let (up, up_pb) = grid(
        include_str!("../../spektrafilm-shaders/wgsl/upsample_bilinear.wgsl"),
        bytemuck::bytes_of(&UpParams { in_w: small_w, in_h: small_h, out_w: width, out_h: height, inv_factor: 1.0 / f as f32, add: 1, _p1: 0, _p2: 0 }),
        small_acc.clone(),
        dst.as_entire_binding(),
        width,
        height,
    );
    let blurs = comps.iter().map(|&(s, k)| blur(s, k, small_in.clone(), small_mid.clone(), small_acc.clone(), small_w, small_h)).collect();
    SmoothField {
        small_w,
        small_h,
        shrink: Some((down, (mid.clone(), acc_at, bytes), up)),
        blurs,
        blur_pipe_h,
        blur_pipe_v,
        _owned: vec![down_pb, up_pb],
    }
}

#[cfg(feature = "wgpu-backend")]
impl SmoothField {
    fn encode_passes(&self, encoder: &mut wgpu::CommandEncoder) {
        let grid = |enc: &mut wgpu::CommandEncoder, g: &GridJob| {
            let mut pass = enc.begin_compute_pass(&wgpu::ComputePassDescriptor { label: Some("smooth_grid"), timestamp_writes: None });
            pass.set_pipeline(&g.pipeline.pipeline);
            pass.set_bind_group(0, &g.bg, &[]);
            pass.dispatch_workgroups(g.out_w.div_ceil(16), g.out_h.div_ceil(16), 1);
        };
        if let Some((down, (acc, at, bytes), _)) = &self.shrink {
            encoder.clear_buffer(acc, *at, Some(*bytes));
            grid(encoder, down);
        }
        let wg = (self.small_w.div_ceil(16), self.small_h.div_ceil(16));
        for job in &self.blurs {
            for (pipe, bg) in [(&self.blur_pipe_h, &job.bg_h), (&self.blur_pipe_v, &job.bg_v)] {
                let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor { label: Some("smooth_blur"), timestamp_writes: None });
                pass.set_pipeline(&pipe.pipeline);
                pass.set_bind_group(0, bg, &[]);
                pass.dispatch_workgroups(wg.0, wg.1, 1);
            }
        }
        if let Some((_, _, up)) = &self.shrink {
            grid(encoder, up);
        }
    }
}

#[cfg(feature = "wgpu-backend")]
struct SimpleBlurState {
    blur: BlurJob,
    blur_pipe_h: CachedPipelineRef,
    blur_pipe_v: CachedPipelineRef,
    n_bytes: u64,
}

#[cfg(feature = "wgpu-backend")]
fn build_simple_blur_state(
    device: &wgpu::Device,
    sigma: f32,
    width: u32,
    height: u32,
    src: &wgpu::Buffer,
    mid: &wgpu::Buffer,
    dst: &wgpu::Buffer,
    label: &str,
    backend: &WgpuBackend,
) -> SimpleBlurState {
    let n_bytes = (width as u64) * (height as u64) * 3 * 4;

    let blur_layout = &[
        wgpu::BufferBindingType::Uniform,
        wgpu::BufferBindingType::Storage { read_only: true },
        wgpu::BufferBindingType::Storage { read_only: true },
        wgpu::BufferBindingType::Storage { read_only: false },
    ];
    let blur_pipe_h = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_h.wgsl"),
        blur_layout,
    );
    let blur_pipe_v = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_v.wgsl"),
        blur_layout,
    );

    #[repr(C)]
    #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
    struct BlurParams {
        width: u32,
        height: u32,
        radius: u32,
        _pad: u32,
    }
    let sigma = sigma.max(0.01);
    let radius = fir_blur_radius(sigma);
    let kernel_size = (2 * radius + 1) as usize;
    let two_sigma_sq = 2.0 * (sigma as f64) * (sigma as f64);
    let r_i32 = radius as i32;
    let mut kernel = Vec::with_capacity(kernel_size);
    for k in 0..kernel_size {
        let x = (k as i32 - r_i32) as f64;
        kernel.push((-x * x / two_sigma_sq).exp());
    }
    let ksum: f64 = kernel.iter().sum();
    let kernel_f32: Vec<f32> = kernel.into_iter().map(|v| (v / ksum) as f32).collect();
    let kernel_buf = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
        label: Some(&format!("{label}_blur_kernel")),
        contents: bytemuck::cast_slice(&kernel_f32),
        usage: wgpu::BufferUsages::STORAGE,
    });
    let params_buf = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
        label: Some(&format!("{label}_blur_params")),
        contents: bytemuck::bytes_of(&BlurParams {
            width,
            height,
            radius,
            _pad: 0,
        }),
        usage: wgpu::BufferUsages::UNIFORM,
    });
    let bg_h = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
        label: Some(&format!("{label}_blur_h_bg")),
        layout: &blur_pipe_h.layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: params_buf.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: src.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 2,
                resource: kernel_buf.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 3,
                resource: mid.as_entire_binding(),
            },
        ],
    });
    let bg_v = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
        label: Some(&format!("{label}_blur_v_bg")),
        layout: &blur_pipe_v.layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: params_buf.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: mid.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 2,
                resource: kernel_buf.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 3,
                resource: dst.as_entire_binding(),
            },
        ],
    });

    SimpleBlurState {
        blur: BlurJob {
            _kernel_buf: kernel_buf,
            _params_buf: params_buf,
            bg_h,
            bg_v,
        },
        blur_pipe_h,
        blur_pipe_v,
        n_bytes,
    }
}

#[cfg(feature = "wgpu-backend")]
impl SimpleBlurState {
    /// `dst`: the scratch the blur was built on, copied back to `dst_main` (the blurred image).
    fn encode_passes(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        wg_xy: (u32, u32),
        dst: &wgpu::Buffer,
        dst_main: &wgpu::Buffer,
    ) {
        {
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some("simple_blur_h"),
                timestamp_writes: None,
            });
            pass.set_pipeline(&self.blur_pipe_h.pipeline);
            pass.set_bind_group(0, &self.blur.bg_h, &[]);
            pass.dispatch_workgroups(wg_xy.0, wg_xy.1, 1);
        }
        {
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some("simple_blur_v"),
                timestamp_writes: None,
            });
            pass.set_pipeline(&self.blur_pipe_v.pipeline);
            pass.set_bind_group(0, &self.blur.bg_v, &[]);
            pass.dispatch_workgroups(wg_xy.0, wg_xy.1, 1);
        }
        encoder.copy_buffer_to_buffer(dst, 0, dst_main, 0, self.n_bytes);
    }
}

#[cfg(feature = "wgpu-backend")]
struct HighlightBoostState {
    _buffers: Vec<wgpu::Buffer>,
    reductions: Vec<(DispatchJob, u32)>,
    boost: DispatchJob,
    n_values: u32,
}

#[cfg(feature = "wgpu-backend")]
fn build_highlight_boost_state(
    device: &wgpu::Device,
    hp: &crate::HighlightBoostGpuParams,
    n_pixels: u32,
    img: &wgpu::Buffer,
    backend: &WgpuBackend,
) -> HighlightBoostState {
    let n_values = n_pixels * 3;
    let mut counts = Vec::new();
    let mut values = n_values;
    loop {
        let blocks = values.div_ceil(2048).max(1);
        counts.push(blocks);
        if blocks == 1 {
            break;
        }
        values = blocks;
    }

    let reduce_pipe = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/max_reduce.wgsl"),
        &[
            wgpu::BufferBindingType::Uniform,
            wgpu::BufferBindingType::Storage { read_only: true },
            wgpu::BufferBindingType::Storage { read_only: false },
        ],
    );
    let boost_pipe = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/highlight_boost.wgsl"),
        &[
            wgpu::BufferBindingType::Uniform,
            wgpu::BufferBindingType::Storage { read_only: true },
            wgpu::BufferBindingType::Storage { read_only: false },
        ],
    );

    let buffers: Vec<wgpu::Buffer> = counts
        .iter()
        .enumerate()
        .map(|(i, &c)| {
            device.create_buffer_t(&wgpu::BufferDescriptor {
                label: Some(&format!("highlight_reduce_{i}")),
                size: (c as u64) * 4,
                usage: wgpu::BufferUsages::STORAGE,
                mapped_at_creation: false,
            })
        })
        .collect();

    #[repr(C)]
    #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
    struct ReduceParams {
        n_values: u32,
        _pad: [u32; 7],
    }

    let mut reductions = Vec::with_capacity(counts.len());
    for (i, &blocks) in counts.iter().enumerate() {
        let pass_values = if i == 0 { n_values } else { counts[i - 1] };
        let params_buf = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
            label: Some(&format!("highlight_reduce_params_{i}")),
            contents: bytemuck::bytes_of(&ReduceParams {
                n_values: pass_values,
                _pad: [0; 7],
            }),
            usage: wgpu::BufferUsages::UNIFORM,
        });
        let input = if i == 0 { img } else { &buffers[i - 1] };
        let output = &buffers[i];
        let bg = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
            label: Some(&format!("highlight_reduce_bg_{i}")),
            layout: &reduce_pipe.layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: params_buf.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: input.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: output.as_entire_binding(),
                },
            ],
        });
        reductions.push((
            DispatchJob {
                _params_buf: params_buf,
                pipeline: reduce_pipe.clone(),
                bg,
            },
            blocks,
        ));
    }

    #[repr(C)]
    #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
    struct BoostParams {
        n_values: u32,
        boost_ev: f32,
        boost_range: f32,
        protect_ev: f32,
    }
    let boost_params = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
        label: Some("highlight_boost_params"),
        contents: bytemuck::bytes_of(&BoostParams {
            n_values,
            boost_ev: hp.boost_ev,
            boost_range: hp.boost_range,
            protect_ev: hp.protect_ev,
        }),
        usage: wgpu::BufferUsages::UNIFORM,
    });
    let final_max = buffers.last().expect("highlight reduction has output");
    let boost_bg = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
        label: Some("highlight_boost_bg"),
        layout: &boost_pipe.layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: boost_params.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: final_max.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 2,
                resource: img.as_entire_binding(),
            },
        ],
    });

    HighlightBoostState {
        _buffers: buffers,
        reductions,
        boost: DispatchJob {
            _params_buf: boost_params,
            pipeline: boost_pipe,
            bg: boost_bg,
        },
        n_values,
    }
}

#[cfg(feature = "wgpu-backend")]
impl HighlightBoostState {
    fn encode_passes(&self, encoder: &mut wgpu::CommandEncoder) {
        for (job, blocks) in &self.reductions {
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some("highlight_reduce"),
                timestamp_writes: None,
            });
            pass.set_pipeline(&job.pipeline.pipeline);
            pass.set_bind_group(0, &job.bg, &[]);
            pass.dispatch_workgroups(*blocks, 1, 1);
        }
        let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
            label: Some("highlight_boost"),
            timestamp_writes: None,
        });
        pass.set_pipeline(&self.boost.pipeline.pipeline);
        pass.set_bind_group(0, &self.boost.bg, &[]);
        pass.dispatch_workgroups(self.n_values.div_ceil(WG_1D), 1, 1);
    }
}

#[cfg(feature = "wgpu-backend")]
struct InplaceUnaryState {
    job: DispatchJob,
}

#[cfg(feature = "wgpu-backend")]
impl InplaceUnaryState {
    fn encode_passes(&self, encoder: &mut wgpu::CommandEncoder, n_pixels: u32) {
        let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
            label: Some("inplace_unary"),
            timestamp_writes: None,
        });
        pass.set_pipeline(&self.job.pipeline.pipeline);
        pass.set_bind_group(0, &self.job.bg, &[]);
        pass.dispatch_workgroups(n_pixels.div_ceil(WG_1D), 1, 1);
    }
}

#[cfg(feature = "wgpu-backend")]
fn build_log_to_linear_state(
    device: &wgpu::Device,
    n_pixels: u32,
    scale: f32,
    img: &wgpu::Buffer,
    backend: &WgpuBackend,
) -> InplaceUnaryState {
    #[repr(C)]
    #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
    struct Params {
        n_pixels: u32,
        scale: f32,
        _pad: [u32; 2],
    }
    let pipe = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/log_to_linear_scaled.wgsl"),
        &[
            wgpu::BufferBindingType::Uniform,
            wgpu::BufferBindingType::Storage { read_only: false },
        ],
    );
    let params_buf = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
        label: Some("print_log_to_linear_params"),
        contents: bytemuck::bytes_of(&Params {
            n_pixels,
            scale,
            _pad: [0; 2],
        }),
        usage: wgpu::BufferUsages::UNIFORM,
    });
    let bg = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
        label: Some("print_log_to_linear_bg"),
        layout: &pipe.layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: params_buf.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: img.as_entire_binding(),
            },
        ],
    });
    InplaceUnaryState {
        job: DispatchJob {
            _params_buf: params_buf,
            pipeline: pipe,
            bg,
        },
    }
}

#[cfg(feature = "wgpu-backend")]
fn build_linear_to_log_state(
    device: &wgpu::Device,
    n_pixels: u32,
    img: &wgpu::Buffer,
    backend: &WgpuBackend,
) -> InplaceUnaryState {
    #[repr(C)]
    #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
    struct Params {
        n_pixels: u32,
        _pad: [u32; 7],
    }
    let pipe = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/linear_to_log10_outer.wgsl"),
        &[
            wgpu::BufferBindingType::Uniform,
            wgpu::BufferBindingType::Storage { read_only: false },
        ],
    );
    let params_buf = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
        label: Some("print_linear_to_log_params"),
        contents: bytemuck::bytes_of(&Params {
            n_pixels,
            _pad: [0; 7],
        }),
        usage: wgpu::BufferUsages::UNIFORM,
    });
    let bg = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
        label: Some("print_linear_to_log_bg"),
        layout: &pipe.layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: params_buf.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: img.as_entire_binding(),
            },
        ],
    });
    InplaceUnaryState {
        job: DispatchJob {
            _params_buf: params_buf,
            pipeline: pipe,
            bg,
        },
    }
}

#[cfg(feature = "wgpu-backend")]
fn build_post_scan_state(
    device: &wgpu::Device,
    n_pixels: u32,
    output_cctf_encoding: bool,
    img: &wgpu::Buffer,
    backend: &WgpuBackend,
) -> InplaceUnaryState {
    #[repr(C)]
    #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
    struct Params {
        n_pixels: u32,
        output_cctf_encoding: u32,
        _pad: [u32; 2],
    }
    let pipe = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/post_scan.wgsl"),
        &[
            wgpu::BufferBindingType::Uniform,
            wgpu::BufferBindingType::Storage { read_only: false },
        ],
    );
    let params_buf = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
        label: Some("post_scan_params"),
        contents: bytemuck::bytes_of(&Params {
            n_pixels,
            output_cctf_encoding: u32::from(output_cctf_encoding),
            _pad: [0; 2],
        }),
        usage: wgpu::BufferUsages::UNIFORM,
    });
    let bg = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
        label: Some("post_scan_bg"),
        layout: &pipe.layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: params_buf.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: img.as_entire_binding(),
            },
        ],
    });
    InplaceUnaryState {
        job: DispatchJob {
            _params_buf: params_buf,
            pipeline: pipe,
            bg,
        },
    }
}

/// Pre-built DIR coupler passes — owns the scratch, kernel and params buffers and the bind groups so they live for the
/// encoder. CPU equivalent: `spektrafilm_model::couplers::apply_density_correction`. Encodes the per-pixel matmul into the
/// correction, then subtracts its diffusion from log_raw (buf_b) in place, log_raw -= (1-w)·core + w·tail:
/// - core: the narrow Gaussian at full size, its V pass adding -(1-w) x the blur into buf_b (when it is wider than
///   IDENTITY_BLUR_SIGMA; else -(1-w) x the correction itself);
/// - tail: the exponential filter of decay `diffusion_tail_px`, as the CPU's (`couplers.rs`, Python's fast_exponential_filter:
///   3 Gaussians, `EXPONENTIAL_GAUSSIAN_FIT`), a `SmoothField` (blurred on a shrunk copy, added back with -w). Until 4.84
///   the GPU used one Gaussian of σ = the decay: ~1.7x narrower in rms than the model the v4 calibrations (sf-eval, CPU)
///   measured;
/// then re-interpolates `density_curves_0` (buf_b → buf_a).
#[cfg(feature = "wgpu-backend")]
struct DirState {
    matmul: DispatchJob,
    core: DirCore,
    tail: SmoothField,
    density_curve_0: DispatchJob,
    blur_pipe_h: CachedPipelineRef,
    blur_pipe_v: CachedPipelineRef,
    /// Buffers the bind groups reference (log_exp, curves), kept alive for the encoder's lifetime.
    _owned: Vec<wgpu::Buffer>,
}

#[cfg(feature = "wgpu-backend")]
enum DirCore {
    Blur(BlurJob),
    Identity(DispatchJob),
}

#[cfg(feature = "wgpu-backend")]
#[allow(clippy::too_many_arguments)]
fn build_dir_state(
    device: &wgpu::Device,
    dp: &crate::DirCouplersGpuParams<'_>,
    width: u32,
    height: u32,
    buf_a: &wgpu::Buffer,
    buf_b: &wgpu::Buffer,
    buf_correction: &wgpu::Buffer,
    backend: &WgpuBackend,
) -> DirState {
    let n_pixels = (width as usize) * (height as usize);
    let uniform = |label: &str, bytes: &[u8]| {
        device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
            label: Some(label),
            contents: bytes,
            usage: wgpu::BufferUsages::UNIFORM,
        })
    };
    let storage = |label: &str, data: &[f32]| {
        device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
            label: Some(label),
            contents: bytemuck::cast_slice(data),
            usage: wgpu::BufferUsages::STORAGE,
        })
    };
    let bind = |label: &str, pipe: &CachedPipelineRef, bufs: &[&wgpu::Buffer]| {
        let entries: Vec<wgpu::BindGroupEntry> = bufs
            .iter()
            .enumerate()
            .map(|(i, b)| wgpu::BindGroupEntry { binding: i as u32, resource: b.as_entire_binding() })
            .collect();
        device.create_bind_group_t(&wgpu::BindGroupDescriptor { label: Some(label), layout: &pipe.layout, entries: &entries })
    };

    // ── 1. dir_matmul: buf_a (density) → correction ──────────────────
    let matmul_pipe = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/dir_matmul.wgsl"),
        &[
            wgpu::BufferBindingType::Uniform,
            wgpu::BufferBindingType::Storage { read_only: true },
            wgpu::BufferBindingType::Storage { read_only: false },
        ],
    );
    #[repr(C)]
    #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
    struct DirMatmulParams {
        n_pixels: u32,
        positive: u32,
        _pad0: u32,
        _pad1: u32,
        density_max: [f32; 4],
        m_row0: [f32; 4],
        m_row1: [f32; 4],
        m_row2: [f32; 4],
    }
    let m = &dp.couplers_matrix_scaled;
    let matmul_params = uniform(
        "dir_matmul_params",
        bytemuck::bytes_of(&DirMatmulParams {
            n_pixels: n_pixels as u32,
            positive: if dp.is_positive { 1 } else { 0 },
            _pad0: 0,
            _pad1: 0,
            density_max: [dp.density_max[0], dp.density_max[1], dp.density_max[2], 0.0],
            m_row0: [m[0][0], m[0][1], m[0][2], 0.0],
            m_row1: [m[1][0], m[1][1], m[1][2], 0.0],
            m_row2: [m[2][0], m[2][1], m[2][2], 0.0],
        }),
    );
    let matmul_bg = bind("dir_matmul_bg", &matmul_pipe, &[&matmul_params, buf_a, buf_correction]);
    let matmul = DispatchJob { _params_buf: matmul_params, pipeline: matmul_pipe, bg: matmul_bg };

    // ── 2. The diffusion, subtracted from buf_b ──────────────────────
    let w = dp.diffusion_tail_weight;
    let (blur_pipe_h, blur_pipe_v) = blur_add_pipes(backend);
    // Core: buf_a (density, spent once the matmul read it) holds the H pass.
    let core = if blur_is_identity(dp.diffusion_size_px) {
        let pipeline = backend.cached_pipeline(
            include_str!("../../spektrafilm-shaders/wgsl/add_scaled.wgsl"),
            &[
                wgpu::BufferBindingType::Uniform,
                wgpu::BufferBindingType::Storage { read_only: true },
                wgpu::BufferBindingType::Storage { read_only: false },
            ],
        );
        #[repr(C)]
        #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
        struct AddScaledParams {
            n_pixels: u32,
            scale: f32,
            clear_first: u32,
            _pad: u32,
        }
        let params = uniform(
            "dir_core_params",
            bytemuck::bytes_of(&AddScaledParams { n_pixels: n_pixels as u32, scale: w - 1.0, clear_first: 0, _pad: 0 }),
        );
        let bg = bind("dir_core_bg", &pipeline, &[&params, buf_correction, buf_b]);
        DirCore::Identity(DispatchJob { _params_buf: params, pipeline, bg })
    } else {
        let s = dp.diffusion_size_px;
        DirCore::Blur(blur_add_job(device, &blur_pipe_h, &blur_pipe_v, s, [w - 1.0; 3], buf_correction.as_entire_binding(), buf_a.as_entire_binding(), buf_b.as_entire_binding(), width, height))
    };
    let tail_comps: Vec<(f32, [f32; 3])> = spektrafilm_math::gaussian::EXPONENTIAL_GAUSSIAN_FIT
        .iter()
        .map(|&(amp, ratio)| ((ratio * dp.diffusion_tail_px as f64) as f32, [-w * amp as f32; 3]))
        .collect();
    let tail = build_smooth_field(device, backend, "dir_tail", &tail_comps, buf_correction, buf_a, buf_b, width, height);

    // ── 3. Final density curve re-interp using density_curves_0: buf_b (corrected log_raw) → buf_a ──
    let density_pipe = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/density_curve_interp.wgsl"),
        &[
            wgpu::BufferBindingType::Uniform,
            wgpu::BufferBindingType::Storage { read_only: true },
            wgpu::BufferBindingType::Storage { read_only: true },
            wgpu::BufferBindingType::Storage { read_only: true },
            wgpu::BufferBindingType::Storage { read_only: false },
        ],
    );
    let log_exp_f32: Vec<f32> = dp.log_exposure.iter().map(|&v| v as f32).collect();
    let curves_f32: Vec<f32> = dp
        .density_curves_0
        .iter()
        .flat_map(|r| r.iter().map(|&v| if v.is_nan() { 0.0 } else { v as f32 }))
        .collect();
    let log_exp_buf = storage("dir_density_log_exp", &log_exp_f32);
    let curves_buf = storage("dir_density_curves_0", &curves_f32);
    #[repr(C)]
    #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
    struct DensityParams {
        width: u32,
        height: u32,
        k: u32,
        uniform_grid: u32,
        gamma_inv: [f32; 3],
        _pad: f32,
    }
    let density_params = uniform(
        "dir_density_params",
        bytemuck::bytes_of(&DensityParams {
            width,
            height,
            k: dp.log_exposure.len() as u32,
            uniform_grid: if is_uniform(dp.log_exposure) { 1 } else { 0 },
            gamma_inv: [(1.0 / dp.gamma_factor) as f32; 3],
            _pad: 0.0,
        }),
    );
    let density_bg = bind("dir_density_bg", &density_pipe, &[&density_params, buf_b, &log_exp_buf, &curves_buf, buf_a]);
    let density_curve_0 = DispatchJob { _params_buf: density_params, pipeline: density_pipe, bg: density_bg };

    DirState {
        matmul,
        core,
        tail,
        density_curve_0,
        blur_pipe_h,
        blur_pipe_v,
        _owned: vec![log_exp_buf, curves_buf],
    }
}

#[cfg(feature = "wgpu-backend")]
impl DirState {
    fn encode_passes(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        n_pixels: u32,
        workgroup_size: u32,
        wg_xy: (u32, u32),
    ) {
        let dispatch_linear = |enc: &mut wgpu::CommandEncoder, job: &DispatchJob| {
            let mut pass = enc.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some("dir_linear"),
                timestamp_writes: None,
            });
            pass.set_pipeline(&job.pipeline.pipeline);
            pass.set_bind_group(0, &job.bg, &[]);
            pass.dispatch_workgroups(n_pixels.div_ceil(workgroup_size), 1, 1);
        };
        dispatch_linear(encoder, &self.matmul); // buf_a → correction
        match &self.core {
            DirCore::Blur(job) => {
                for (pipe, bg) in [(&self.blur_pipe_h, &job.bg_h), (&self.blur_pipe_v, &job.bg_v)] {
                    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                        label: Some("dir_core_blur"),
                        timestamp_writes: None,
                    });
                    pass.set_pipeline(&pipe.pipeline);
                    pass.set_bind_group(0, bg, &[]);
                    pass.dispatch_workgroups(wg_xy.0, wg_xy.1, 1);
                }
            }
            DirCore::Identity(job) => dispatch_linear(encoder, job),
        } // buf_b -= (1-w)·core
        self.tail.encode_passes(encoder); // buf_b -= w·tail
        dispatch_linear(encoder, &self.density_curve_0); // buf_b → buf_a (corrected)
    }
}

/// Pre-built unsharp mask pass — owns the blur and the combine dispatch.
///
/// CPU equivalent: `spektrafilm_model::diffusion::apply_unsharp_mask`.
/// buf_b is blurred into buf_c through buf_a; the combine shader writes to
/// buf_a (avoids same-pass aliasing), and `encode_passes` then
/// `copy_buffer_to_buffer`s the result back into buf_b so the rest of the
/// pipeline doesn't need to know about the temporary.
#[cfg(feature = "wgpu-backend")]
struct UnsharpState {
    blur: BlurJob,
    combine: DispatchJob,
    blur_pipe_h: CachedPipelineRef,
    blur_pipe_v: CachedPipelineRef,
}

#[cfg(feature = "wgpu-backend")]
fn build_unsharp_state(
    device: &wgpu::Device,
    up: &crate::UnsharpGpuParams,
    width: u32,
    height: u32,
    buf_a: &wgpu::Buffer,
    buf_b: &wgpu::Buffer,
    buf_c: &wgpu::Buffer,
    backend: &WgpuBackend,
) -> UnsharpState {
    let n_pixels = (width as usize) * (height as usize);

    // ── Blur: buf_b → buf_a (mid) → buf_c
    let blur_layout = &[
        wgpu::BufferBindingType::Uniform,
        wgpu::BufferBindingType::Storage { read_only: true },
        wgpu::BufferBindingType::Storage { read_only: true },
        wgpu::BufferBindingType::Storage { read_only: false },
    ];
    let blur_pipe_h = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_h.wgsl"),
        blur_layout,
    );
    let blur_pipe_v = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_v.wgsl"),
        blur_layout,
    );

    let sigma = up.sigma_px.max(0.01);
    let radius = fir_blur_radius(sigma);
    let kernel_size = (2 * radius + 1) as usize;
    let sigma_f64 = sigma as f64;
    let two_sigma_sq = 2.0 * sigma_f64 * sigma_f64;
    let r_i32 = radius as i32;
    let mut kernel = Vec::with_capacity(kernel_size);
    for k in 0..kernel_size {
        let x = (k as i32 - r_i32) as f64;
        kernel.push((-x * x / two_sigma_sq).exp());
    }
    let sum: f64 = kernel.iter().sum();
    let kernel_f32: Vec<f32> = kernel.into_iter().map(|v| (v / sum) as f32).collect();

    let kernel_buf = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
        label: Some("unsharp_blur_kernel"),
        contents: bytemuck::cast_slice(&kernel_f32),
        usage: wgpu::BufferUsages::STORAGE,
    });
    #[repr(C)]
    #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
    struct BlurParams {
        width: u32,
        height: u32,
        radius: u32,
        _pad: u32,
    }
    let params = BlurParams {
        width,
        height,
        radius,
        _pad: 0,
    };
    let params_buf = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
        label: Some("unsharp_blur_params"),
        contents: bytemuck::bytes_of(&params),
        usage: wgpu::BufferUsages::UNIFORM,
    });
    let bg_h = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
        label: Some("unsharp_blur_h_bg"),
        layout: &blur_pipe_h.layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: params_buf.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: buf_b.as_entire_binding(),
            }, // src
            wgpu::BindGroupEntry {
                binding: 2,
                resource: kernel_buf.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 3,
                resource: buf_a.as_entire_binding(),
            }, // mid
        ],
    });
    let bg_v = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
        label: Some("unsharp_blur_v_bg"),
        layout: &blur_pipe_v.layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: params_buf.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: buf_a.as_entire_binding(),
            }, // mid
            wgpu::BindGroupEntry {
                binding: 2,
                resource: kernel_buf.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 3,
                resource: buf_c.as_entire_binding(),
            }, // blurred output
        ],
    });
    let blur = BlurJob {
        _kernel_buf: kernel_buf,
        _params_buf: params_buf,
        bg_h,
        bg_v,
    };

    // ── Combine: out = (1+amount)*orig - amount*blurred
    let combine_pipe = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/unsharp_combine.wgsl"),
        &[
            wgpu::BufferBindingType::Uniform,
            wgpu::BufferBindingType::Storage { read_only: true },
            wgpu::BufferBindingType::Storage { read_only: true },
            wgpu::BufferBindingType::Storage { read_only: false },
        ],
    );
    #[repr(C)]
    #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
    struct CombineParams {
        n_pixels: u32,
        amount: f32,
        t0: f32,
        t1: f32,
    }
    let combine_params = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
        label: Some("unsharp_combine_params"),
        contents: bytemuck::bytes_of(&CombineParams {
            n_pixels: n_pixels as u32,
            amount: up.amount,
            t0: up.threshold[0],
            t1: up.threshold[1],
        }),
        usage: wgpu::BufferUsages::UNIFORM,
    });
    let combine_bg = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
        label: Some("unsharp_combine_bg"),
        layout: &combine_pipe.layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: combine_params.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: buf_b.as_entire_binding(),
            }, // a = original
            wgpu::BindGroupEntry {
                binding: 2,
                resource: buf_c.as_entire_binding(),
            }, // b = blurred
            wgpu::BindGroupEntry {
                binding: 3,
                resource: buf_a.as_entire_binding(),
            }, // out = sharpened
        ],
    });
    let combine = DispatchJob {
        _params_buf: combine_params,
        pipeline: combine_pipe,
        bg: combine_bg,
    };

    UnsharpState { blur, combine, blur_pipe_h, blur_pipe_v }
}

#[cfg(feature = "wgpu-backend")]
impl UnsharpState {
    fn encode_passes(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        n_pixels: u32,
        workgroup_size: u32,
        wg_xy: (u32, u32),
        buf_a: &wgpu::Buffer,
        buf_b: &wgpu::Buffer,
        img_bytes: u64,
    ) {
        // Blur H + V.
        {
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some("unsharp_blur_h"),
                timestamp_writes: None,
            });
            pass.set_pipeline(&self.blur_pipe_h.pipeline);
            pass.set_bind_group(0, &self.blur.bg_h, &[]);
            pass.dispatch_workgroups(wg_xy.0, wg_xy.1, 1);
        }
        {
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some("unsharp_blur_v"),
                timestamp_writes: None,
            });
            pass.set_pipeline(&self.blur_pipe_v.pipeline);
            pass.set_bind_group(0, &self.blur.bg_v, &[]);
            pass.dispatch_workgroups(wg_xy.0, wg_xy.1, 1);
        }
        // Combine.
        {
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some("unsharp_combine"),
                timestamp_writes: None,
            });
            pass.set_pipeline(&self.combine.pipeline.pipeline);
            pass.set_bind_group(0, &self.combine.bg, &[]);
            pass.dispatch_workgroups((n_pixels + workgroup_size - 1) / workgroup_size, 1, 1);
        }
        // Copy sharpened result back into buf_b so the downstream
        // readback sees it without needing to know we used a temp.
        encoder.copy_buffer_to_buffer(buf_a, 0, buf_b, 0, img_bytes);
    }
}

/// Pre-built glare pass — owns the noise-gen dispatch, optional blur,
/// and the additive RGB apply.
///
/// CPU equivalent:
/// `spektrafilm_model::glare::{compute_random_glare_amount,
/// add_glare_with_amount}`. Operates on buf_b (the RGB output of
/// scan_spectral) in place; the lognormal noise is held in a fresh
/// scratch buffer, blurred via the existing 3-channel separable
/// Gaussian.
#[cfg(feature = "wgpu-backend")]
struct GlareState {
    _scratch: wgpu::Buffer,
    gen_dispatch: DispatchJob,
    blur: Option<BlurJob>,
    apply_dispatch: DispatchJob,
    blur_pipe_h: CachedPipelineRef,
    blur_pipe_v: CachedPipelineRef,
}

#[cfg(feature = "wgpu-backend")]
fn build_glare_state(
    device: &wgpu::Device,
    gp: &crate::GlareGpuParams,
    width: u32,
    height: u32,
    buf_a: &wgpu::Buffer,
    buf_b: &wgpu::Buffer,
    backend: &WgpuBackend,
) -> GlareState {
    let n_pixels = (width as usize) * (height as usize);
    let img_bytes = (n_pixels * 3 * 4) as u64;

    let scratch = device.create_buffer_t(&wgpu::BufferDescriptor {
        label: Some("glare_scratch"),
        size: img_bytes,
        usage: wgpu::BufferUsages::STORAGE
            | wgpu::BufferUsages::COPY_DST
            | wgpu::BufferUsages::COPY_SRC,
        mapped_at_creation: false,
    });

    // ── Noise generation ──────────────────────────────────────────────
    let gen_pipe = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/glare_gen.wgsl"),
        &[
            wgpu::BufferBindingType::Uniform,
            wgpu::BufferBindingType::Storage { read_only: false },
        ],
    );
    #[repr(C)]
    #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
    struct GenParams {
        n_pixels: u32,
        base_seed: u32,
        mu: f32,
        sigma: f32,
    }
    let gen_params = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
        label: Some("glare_gen_params"),
        contents: bytemuck::bytes_of(&GenParams {
            n_pixels: n_pixels as u32,
            base_seed: gp.base_seed,
            mu: gp.mu,
            sigma: gp.sigma,
        }),
        usage: wgpu::BufferUsages::UNIFORM,
    });
    let gen_bg = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
        label: Some("glare_gen_bg"),
        layout: &gen_pipe.layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: gen_params.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: scratch.as_entire_binding(),
            },
        ],
    });
    let gen_dispatch = DispatchJob {
        _params_buf: gen_params,
        pipeline: gen_pipe,
        bg: gen_bg,
    };

    // ── Optional blur (separable, in place on scratch via buf_a mid) ──
    let blur_layout = &[
        wgpu::BufferBindingType::Uniform,
        wgpu::BufferBindingType::Storage { read_only: true },
        wgpu::BufferBindingType::Storage { read_only: true },
        wgpu::BufferBindingType::Storage { read_only: false },
    ];
    let blur_pipe_h = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_h.wgsl"),
        blur_layout,
    );
    let blur_pipe_v = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_v.wgsl"),
        blur_layout,
    );
    let blur = if gp.blur_px > 0.0 {
        let sigma = gp.blur_px.max(0.01);
        let radius = fir_blur_radius(sigma);
        let kernel_size = (2 * radius + 1) as usize;
        let sigma_f64 = sigma as f64;
        let two_sigma_sq = 2.0 * sigma_f64 * sigma_f64;
        let r_i32 = radius as i32;
        let mut kernel = Vec::with_capacity(kernel_size);
        for k in 0..kernel_size {
            let x = (k as i32 - r_i32) as f64;
            kernel.push((-x * x / two_sigma_sq).exp());
        }
        let sum: f64 = kernel.iter().sum();
        let kernel_f32: Vec<f32> = kernel.into_iter().map(|v| (v / sum) as f32).collect();

        let kernel_buf = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
            label: Some("glare_blur_kernel"),
            contents: bytemuck::cast_slice(&kernel_f32),
            usage: wgpu::BufferUsages::STORAGE,
        });
        #[repr(C)]
        #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
        struct BlurParams {
            width: u32,
            height: u32,
            radius: u32,
            _pad: u32,
        }
        let params = BlurParams {
            width,
            height,
            radius,
            _pad: 0,
        };
        let params_buf = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
            label: Some("glare_blur_params"),
            contents: bytemuck::bytes_of(&params),
            usage: wgpu::BufferUsages::UNIFORM,
        });
        let bg_h = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
            label: Some("glare_blur_h_bg"),
            layout: &blur_pipe_h.layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: params_buf.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: scratch.as_entire_binding(),
                }, // src (read)
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: kernel_buf.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 3,
                    resource: buf_a.as_entire_binding(),
                }, // mid
            ],
        });
        let bg_v = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
            label: Some("glare_blur_v_bg"),
            layout: &blur_pipe_v.layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: params_buf.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: buf_a.as_entire_binding(),
                }, // mid (read)
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: kernel_buf.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 3,
                    resource: scratch.as_entire_binding(),
                }, // back into scratch (separate pass — no aliasing)
            ],
        });
        Some(BlurJob {
            _kernel_buf: kernel_buf,
            _params_buf: params_buf,
            bg_h,
            bg_v,
        })
    } else {
        None
    };

    // ── Apply: image[c] += glare_amount * rgb_offset[c] ───────────────
    let apply_pipe = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/glare_apply.wgsl"),
        &[
            wgpu::BufferBindingType::Uniform,
            wgpu::BufferBindingType::Storage { read_only: true },
            wgpu::BufferBindingType::Storage { read_only: false },
        ],
    );
    #[repr(C)]
    #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
    struct ApplyParams {
        n_pixels: u32,
        _pad0: u32,
        _pad1: u32,
        _pad2: u32,
        offset: [f32; 4],
    }
    let apply_params = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
        label: Some("glare_apply_params"),
        contents: bytemuck::bytes_of(&ApplyParams {
            n_pixels: n_pixels as u32,
            _pad0: 0,
            _pad1: 0,
            _pad2: 0,
            offset: [gp.rgb_offset[0], gp.rgb_offset[1], gp.rgb_offset[2], 0.0],
        }),
        usage: wgpu::BufferUsages::UNIFORM,
    });
    let apply_bg = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
        label: Some("glare_apply_bg"),
        layout: &apply_pipe.layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: apply_params.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: scratch.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 2,
                resource: buf_b.as_entire_binding(),
            },
        ],
    });
    let apply_dispatch = DispatchJob {
        _params_buf: apply_params,
        pipeline: apply_pipe,
        bg: apply_bg,
    };

    GlareState {
        _scratch: scratch,
        gen_dispatch,
        blur,
        apply_dispatch,
        blur_pipe_h,
        blur_pipe_v,
    }
}

#[cfg(feature = "wgpu-backend")]
impl GlareState {
    fn encode_passes(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        n_pixels: u32,
        workgroup_size: u32,
        wg_xy: (u32, u32),
    ) {
        // 1. Noise generation.
        {
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some("glare_gen"),
                timestamp_writes: None,
            });
            pass.set_pipeline(&self.gen_dispatch.pipeline.pipeline);
            pass.set_bind_group(0, &self.gen_dispatch.bg, &[]);
            pass.dispatch_workgroups((n_pixels + workgroup_size - 1) / workgroup_size, 1, 1);
        }
        // 2. Optional blur.
        if let Some(b) = &self.blur {
            {
                let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                    label: Some("glare_blur_h"),
                    timestamp_writes: None,
                });
                pass.set_pipeline(&self.blur_pipe_h.pipeline);
                pass.set_bind_group(0, &b.bg_h, &[]);
                pass.dispatch_workgroups(wg_xy.0, wg_xy.1, 1);
            }
            {
                let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                    label: Some("glare_blur_v"),
                    timestamp_writes: None,
                });
                pass.set_pipeline(&self.blur_pipe_v.pipeline);
                pass.set_bind_group(0, &b.bg_v, &[]);
                pass.dispatch_workgroups(wg_xy.0, wg_xy.1, 1);
            }
        }
        // 3. Apply onto buf_b.
        {
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some("glare_apply"),
                timestamp_writes: None,
            });
            pass.set_pipeline(&self.apply_dispatch.pipeline.pipeline);
            pass.set_bind_group(0, &self.apply_dispatch.bg, &[]);
            pass.dispatch_workgroups((n_pixels + workgroup_size - 1) / workgroup_size, 1, 1);
        }
    }
}

/// Pre-built output gamut compression pass — a single per-pixel dispatch
/// in place on `buf_b` (the scan output), between glare and unsharp,
/// matching the CPU scanning order. Owns the uniform + `C_max` table
/// buffers so they outlive the encoder.
///
/// CPU equivalent: `OutputGamutCompress::compress`.
#[cfg(feature = "wgpu-backend")]
struct GamutState {
    _cmax_buf: wgpu::Buffer,
    dispatch: DispatchJob,
}

#[cfg(feature = "wgpu-backend")]
fn build_gamut_state(
    device: &wgpu::Device,
    gp: &crate::GamutGpuParams<'_>,
    buf_b: &wgpu::Buffer,
    n_pixels: u32,
    backend: &WgpuBackend,
) -> GamutState {
    let pipe = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/gamut_compress.wgsl"),
        &[
            wgpu::BufferBindingType::Uniform,
            wgpu::BufferBindingType::Storage { read_only: true },
            wgpu::BufferBindingType::Storage { read_only: false },
        ],
    );
    #[repr(C)]
    #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
    struct GamutParams {
        n_pixels: u32,
        mode: u32,
        n_l: u32,
        n_h: u32,
        knee: [f32; 4],
        lightness: [f32; 4],
        lspace: [f32; 4],
    }
    let lightness = match gp.lightness {
        Some([t, l, p]) => [t, l, p, 1.0],
        None => [0.0, 1.0, 1.0, 0.0],
    };
    let params_buf = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
        label: Some("gamut_params"),
        contents: bytemuck::bytes_of(&GamutParams {
            n_pixels,
            mode: gp.mode,
            n_l: gp.n_l,
            n_h: gp.n_h,
            knee: [gp.knee[0], gp.knee[1], gp.knee[2], 0.0],
            lightness,
            lspace: [gp.l_white, gp.l_min, gp.l_max, 0.0],
        }),
        usage: wgpu::BufferUsages::UNIFORM,
    });
    // aces_rgc carries no table — bind a 1-element placeholder (the shader
    // never reads it on that mode; wgpu requires a non-empty binding).
    let cmax_buf = if gp.cmax.is_empty() {
        backend.static_storage("gamut_cmax", bytemuck::cast_slice(&[0.0f32]))
    } else {
        backend.static_storage_f64("gamut_cmax", gp.cmax)
    };
    let bg = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
        label: Some("gamut_bg"),
        layout: &pipe.layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: params_buf.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: cmax_buf.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 2,
                resource: buf_b.as_entire_binding(),
            },
        ],
    });
    GamutState {
        _cmax_buf: cmax_buf,
        dispatch: DispatchJob {
            _params_buf: params_buf,
            pipeline: pipe,
            bg,
        },
    }
}

#[cfg(feature = "wgpu-backend")]
impl GamutState {
    fn encode_passes(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        n_pixels: u32,
        workgroup_size: u32,
    ) {
        let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
            label: Some("gamut_compress"),
            timestamp_writes: None,
        });
        pass.set_pipeline(&self.dispatch.pipeline.pipeline);
        pass.set_bind_group(0, &self.dispatch.bg, &[]);
        pass.dispatch_workgroups((n_pixels + workgroup_size - 1) / workgroup_size, 1, 1);
    }
}

/// The grain (`grain_hash.wgsl`) on the density in `buf_a`: the deviation, blurred to the dye clouds' size (H pass into `buf_b`,
/// free here) and added; with clouds under a pixel the grain pass adds it itself. CPU: core filming.rs.
#[cfg(feature = "wgpu-backend")]
struct GrainState {
    grain: DispatchJob,
    blur: Option<BlurAddState>,
}

#[cfg(feature = "wgpu-backend")]
struct BlurAddState {
    job: BlurJob,
    pipe_h: CachedPipelineRef,
    pipe_v: CachedPipelineRef,
}

/// The pipelines of `blur_add_job`: (H, V).
#[cfg(feature = "wgpu-backend")]
fn blur_add_pipes(backend: &WgpuBackend) -> (CachedPipelineRef, CachedPipelineRef) {
    let layout = &[
        wgpu::BufferBindingType::Uniform,
        wgpu::BufferBindingType::Storage { read_only: true },
        wgpu::BufferBindingType::Storage { read_only: true },
        wgpu::BufferBindingType::Storage { read_only: false },
    ];
    (
        backend.cached_pipeline(include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_h.wgsl"), layout),
        backend.cached_pipeline(include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_v_add.wgsl"), layout),
    )
}

/// One separable gaussian blur (grain, halation, DIR diffusion): H pass `src` -> `mid`, the V pass adds `scale` (per channel) x
/// the blurred value into `dst`.
#[cfg(feature = "wgpu-backend")]
#[allow(clippy::too_many_arguments)]
fn blur_add_job(
    device: &wgpu::Device,
    pipe_h: &CachedPipelineRef,
    pipe_v: &CachedPipelineRef,
    sigma: f32,
    scale: [f32; 3],
    src: wgpu::BindingResource<'_>,
    mid: wgpu::BindingResource<'_>,
    dst: wgpu::BindingResource<'_>,
    width: u32,
    height: u32,
) -> BlurJob {
    let sigma = sigma.max(0.01);
    let radius = fir_blur_radius(sigma);
    let two_sigma_sq = 2.0 * (sigma as f64) * (sigma as f64);
    let r = radius as i64;
    let kernel: Vec<f64> = (-r..=r).map(|k| (-((k * k) as f64) / two_sigma_sq).exp()).collect();
    let sum: f64 = kernel.iter().sum();
    let kernel: Vec<f32> = kernel.iter().map(|v| (v / sum) as f32).collect();
    let kernel_buf = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
        label: Some("blur_add_kernel"),
        contents: bytemuck::cast_slice(&kernel),
        usage: wgpu::BufferUsages::STORAGE,
    });
    #[repr(C)]
    #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
    struct BlurParams {
        width: u32,
        height: u32,
        radius: u32,
        _pad: u32,
        scale: [f32; 4], // the V pass only
    }
    let params_buf = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
        label: Some("blur_add_params"),
        contents: bytemuck::bytes_of(&BlurParams { width, height, radius, _pad: 0, scale: [scale[0], scale[1], scale[2], 0.0] }),
        usage: wgpu::BufferUsages::UNIFORM,
    });
    let bg = |label, layout: &wgpu::BindGroupLayout, input: wgpu::BindingResource<'_>, out: wgpu::BindingResource<'_>| {
        device.create_bind_group_t(&wgpu::BindGroupDescriptor {
            label: Some(label),
            layout,
            entries: &[
                wgpu::BindGroupEntry { binding: 0, resource: params_buf.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 1, resource: input },
                wgpu::BindGroupEntry { binding: 2, resource: kernel_buf.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 3, resource: out },
            ],
        })
    };
    let bg_h = bg("blur_add_h_bg", &pipe_h.layout, src, mid.clone());
    let bg_v = bg("blur_add_v_bg", &pipe_v.layout, mid, dst);
    BlurJob { _kernel_buf: kernel_buf, _params_buf: params_buf, bg_h, bg_v }
}

#[cfg(feature = "wgpu-backend")]
fn build_grain_state(
    device: &wgpu::Device,
    gp: &crate::GrainGpuParams,
    width: u32,
    height: u32,
    buf_a: &wgpu::Buffer,
    buf_b: &wgpu::Buffer,
    grain_dev: &wgpu::Buffer,
    backend: &WgpuBackend,
) -> GrainState {
    let g = &gp.hash;
    // `grain_dev` is written whole by the grain pass before the blur reads it; bound but untouched when the pass adds.
    let blurred = gp.cloud_px > 0.0;
    let pipeline = backend.cached_pipeline(
        include_str!("../../spektrafilm-shaders/wgsl/grain_hash.wgsl"),
        &[
            wgpu::BufferBindingType::Uniform,
            wgpu::BufferBindingType::Storage { read_only: false },
            wgpu::BufferBindingType::Storage { read_only: false },
        ],
    );
    #[repr(C)]
    #[derive(Copy, Clone, bytemuck::Pod, bytemuck::Zeroable)]
    struct HashParams {
        width: u32,
        height: u32,
        monochrome: u32,
        add: u32,
        seed: [u32; 2],
        origin: [u32; 2],
        density_min: [f32; 4],
        density_max: [f32; 4],
        n_particles: [f32; 4],
        uniformity: [f32; 4],
        fast_count_frac: f32,
        fast_od_share: f32,
        fast_k: f32,
        layer_coupling: f32,
        amount: f32,
        _pad: [f32; 3], // the WGSL struct's size rounds up to 16 bytes
    }
    let v4 = |a: [f32; 3]| [a[0], a[1], a[2], 0.0];
    let params_buf = device.create_buffer_init_t(&wgpu::util::BufferInitDescriptor {
        label: Some("grain_hash_params"),
        contents: bytemuck::bytes_of(&HashParams {
            width,
            height,
            monochrome: g.monochrome as u32,
            add: !blurred as u32,
            seed: [g.seed as u32, (g.seed >> 32) as u32],
            origin: g.origin,
            density_min: v4(g.density_min),
            density_max: v4(g.density_max),
            n_particles: v4(g.n_particles),
            uniformity: v4(g.uniformity),
            fast_count_frac: g.fast_count_frac,
            fast_od_share: g.fast_od_share,
            fast_k: g.fast_k,
            layer_coupling: g.layer_coupling,
            amount: g.amount,
            _pad: [0.0; 3],
        }),
        usage: wgpu::BufferUsages::UNIFORM,
    });
    let bg = device.create_bind_group_t(&wgpu::BindGroupDescriptor {
        label: Some("grain_hash_bg"),
        layout: &pipeline.layout,
        entries: &[
            wgpu::BindGroupEntry { binding: 0, resource: params_buf.as_entire_binding() },
            wgpu::BindGroupEntry { binding: 1, resource: buf_a.as_entire_binding() },
            wgpu::BindGroupEntry { binding: 2, resource: grain_dev.as_entire_binding() },
        ],
    });
    let blur = blurred.then(|| {
        let (pipe_h, pipe_v) = blur_add_pipes(backend);
        BlurAddState { job: blur_add_job(device, &pipe_h, &pipe_v, gp.cloud_px, [1.0; 3], grain_dev.as_entire_binding(), buf_b.as_entire_binding(), buf_a.as_entire_binding(), width, height), pipe_h, pipe_v }
    });
    GrainState { grain: DispatchJob { _params_buf: params_buf, pipeline, bg }, blur }
}

#[cfg(feature = "wgpu-backend")]
impl GrainState {
    fn encode_passes(&self, encoder: &mut wgpu::CommandEncoder, n_pixels: u32, workgroup_size: u32, wg_xy: (u32, u32)) {
        let mut pass = |label, pipe: &CachedPipelineRef, bg: &wgpu::BindGroup, wg: (u32, u32)| {
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor { label: Some(label), timestamp_writes: None });
            pass.set_pipeline(&pipe.pipeline);
            pass.set_bind_group(0, bg, &[]);
            pass.dispatch_workgroups(wg.0, wg.1, 1);
        };
        pass("grain", &self.grain.pipeline, &self.grain.bg, (n_pixels.div_ceil(workgroup_size), 1));
        if let Some(b) = &self.blur {
            pass("grain_blur_h", &b.pipe_h, &b.job.bg_h, wg_xy);
            pass("grain_blur_v", &b.pipe_v, &b.job.bg_v, wg_xy);
        }
    }
}

/// Detects whether a 1D sequence is uniformly spaced (within tight tolerance).
#[cfg(feature = "wgpu-backend")]
fn is_uniform(xs: &[f64]) -> bool {
    if xs.len() < 3 {
        return true;
    }
    let step = (xs[xs.len() - 1] - xs[0]) / (xs.len() as f64 - 1.0);
    let tol = step.abs() * 1e-9 + 1e-12;
    for i in 1..xs.len() {
        let expected = xs[0] + (i as f64) * step;
        if (xs[i] - expected).abs() > tol {
            return false;
        }
    }
    true
}

#[cfg(test)]
mod scan_lut_shader_tests {
    /// No adapter in CI: at least check the Frontier LUT shader parses and validates.
    #[test]
    fn scan_lut_wgsl_validates() {
        let src = include_str!("../../spektrafilm-shaders/wgsl/scan_lut.wgsl");
        let module = wgpu::naga::front::wgsl::parse_str(src).expect("wgsl parse");
        wgpu::naga::valid::Validator::new(
            wgpu::naga::valid::ValidationFlags::all(),
            wgpu::naga::valid::Capabilities::all(),
        )
        .validate(&module)
        .expect("wgsl validate");
    }
}

#[cfg(test)]
mod grain_hash_shader_tests {
    #[test]
    fn grain_hash_wgsl_validates() {
        let src = include_str!("../../spektrafilm-shaders/wgsl/grain_hash.wgsl");
        let module = wgpu::naga::front::wgsl::parse_str(src).expect("wgsl parse");
        wgpu::naga::valid::Validator::new(
            wgpu::naga::valid::ValidationFlags::all(),
            wgpu::naga::valid::Capabilities::all(),
        )
        .validate(&module)
        .expect("wgsl validate");
    }
}

#[cfg(test)]
mod blur_add_shader_tests {
    /// No adapter in CI: at least check the blur shaders that add or mix parse and validate.
    #[test]
    fn blur_add_wgsl_validates() {
        for src in [
            include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_h.wgsl"),
            include_str!("../../spektrafilm-shaders/wgsl/gaussian_blur_v_add.wgsl"),
            include_str!("../../spektrafilm-shaders/wgsl/scatter_mix_v.wgsl"),
        ] {
            let module = wgpu::naga::front::wgsl::parse_str(src).expect("wgsl parse");
            wgpu::naga::valid::Validator::new(
                wgpu::naga::valid::ValidationFlags::all(),
                wgpu::naga::valid::Capabilities::all(),
            )
            .validate(&module)
            .expect("wgsl validate");
        }
    }
}
