// The film's grain on the density CMY: `spektrafilm_model::grain_hash::grain_dev` (the Rust reference; keep the two in lockstep).
// Per pixel and dye layer, two crystal populations (fast: few and big, slow: many and small) develop a Poisson number of crystals
// whose mean gives the layer's density. The deviation goes to `grain_dev`, to be blurred to the dye clouds' size and added
// (gaussian_blur_v_add.wgsl), or straight onto the density when the clouds are smaller than a pixel (`add`).

struct Params {
    width: u32,
    height: u32,
    monochrome: u32,
    add: u32,
    seed_lo: u32,
    seed_hi: u32,
    origin_x: u32,
    origin_y: u32,
    density_min: vec4<f32>,
    density_max: vec4<f32>,       // includes density_min
    n_particles: vec4<f32>,
    uniformity: vec4<f32>,
    fast_count_frac: f32,
    fast_od_share: f32,
    fast_k: f32,
    layer_coupling: f32,
    amount: f32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> density_cmy: array<f32>;
@group(0) @binding(2) var<storage, read_write> grain_dev: array<f32>;

const EXACT_MAX_MEAN: f32 = 30.0;
const MAX_STEPS: u32 = 120u;

fn pcg(x: u32) -> u32 {
    let s = x * 747796405u + 2891336453u;
    let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
    return (w >> 22u) ^ w;
}

fn unit_open(x: u32) -> f32 {
    return (f32(x >> 8u) + 0.5) * (1.0 / 16777216.0);
}

fn stream_key(stream: u32) -> u32 {
    return pcg(params.seed_lo ^ pcg(params.seed_hi ^ 0x68e31da4u) ^ pcg(stream * 0x9e3779b9u + 0x7f4a7c15u));
}

fn pixel_state(key: u32, gx: u32, gy: u32) -> u32 {
    var h = pcg(key ^ (gx * 0x9e3779b1u));
    h = pcg(h ^ (gy * 0x85ebca6bu) ^ 0x27d4eb2fu);
    return pcg(h + key);
}

fn draw(st: ptr<function, u32>) -> f32 {
    *st = pcg(*st);
    return unit_open(*st);
}

fn poisson(lambda: f32, st: ptr<function, u32>) -> f32 {
    if lambda < EXACT_MAX_MEAN {
        let u = draw(st);
        var f = exp(-lambda);
        var c = f;
        var k = 0.0;
        for (var i = 0u; i < MAX_STEPS; i++) {
            if u <= c { break; }
            k += 1.0;
            f *= lambda / k;
            let c2 = c + f;
            if c2 == c { break; }
            c = c2;
        }
        return k;
    }
    let u1 = draw(st);
    let u2 = draw(st);
    let z = sqrt(-2.0 * log(u1)) * cos(6.2831855 * u2);
    return max(floor(lambda + sqrt(lambda) * z + 0.5), 0.0);
}

fn grain(d: vec3<f32>, gx: u32, gy: u32) -> vec3<f32> {
    var devs = vec3<f32>(0.0);
    for (var ch = 0u; ch < 3u; ch++) {
        let layer = select(ch, 0u, params.monochrome != 0u);
        let dmax = params.density_max[ch];
        let p = clamp((d[ch] + params.density_min[ch]) / dmax, 1e-6, 1.0 - 1e-6);
        let p_fast = 1.0 - pow(1.0 - p, params.fast_k);
        let w_slow = 1.0 - params.fast_od_share;
        let ps = vec2<f32>(p_fast, clamp((p - params.fast_od_share * p_fast) / w_slow, 0.0, 1.0));
        let w = vec2<f32>(params.fast_od_share, w_slow);
        let n = params.n_particles[ch] * vec2<f32>(params.fast_count_frac, 1.0 - params.fast_count_frac);
        let sat = 1.0 - ps * params.uniformity[ch];
        var dev = 0.0;
        for (var pop = 0u; pop < 2u; pop++) {
            var st = pixel_state(stream_key(layer + pop * 10u), gx, gy);
            dev += (poisson(n[pop] * ps[pop] / sat[pop], &st) * sat[pop] / n[pop] - ps[pop]) * dmax * w[pop];
        }
        devs[ch] = dev;
    }
    let mean = (devs.x + devs.y + devs.z) * (1.0 / 3.0);
    return params.amount * (devs + params.layer_coupling * (vec3<f32>(mean) - devs));
}

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
    let idx = gid.x;
    if idx >= params.width * params.height { return; }
    let base = idx * 3u;
    let d = vec3<f32>(density_cmy[base], density_cmy[base + 1u], density_cmy[base + 2u]);
    let o = grain(d, params.origin_x + idx % params.width, params.origin_y + idx / params.width);
    for (var c = 0u; c < 3u; c++) {
        if params.add != 0u { density_cmy[base + c] = d[c] + o[c]; } else { grain_dev[base + c] = o[c]; }
    }
}
