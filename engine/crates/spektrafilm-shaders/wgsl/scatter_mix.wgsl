// Emulsion scatter, final mix, per channel c: result = (1 - wide[c]) * narrow + wide[c] * wide_blur (CPU: apply_halation_um).

struct Params {
    n_pixels: u32,
    _pad0: u32,
    _pad1: u32,
    _pad2: u32,
    wide: vec4<f32>, // .xyz used, .w padding
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> narrow_buf: array<f32>;
@group(0) @binding(2) var<storage, read> wide_buf: array<f32>;
@group(0) @binding(3) var<storage, read_write> result: array<f32>;

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
    let idx = gid.x;
    if idx >= params.n_pixels { return; }
    let base = idx * 3u;
    for (var c = 0u; c < 3u; c++) {
        result[base + c] = mix(narrow_buf[base + c], wide_buf[base + c], params.wide[c]);
    }
}
