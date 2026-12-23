// Emulsion scatter, the wide blur's vertical pass and the final mix in one, per channel c:
//   result = (1 - wide[c]) * narrow + wide[c] * wide_blur (CPU: apply_halation_um).
// `input` is the wide blur's horizontal pass (gaussian_blur_h.wgsl, same uniform buffer without `wide`); the sum is
// gaussian_blur_v.wgsl's, mixed straight away instead of through a full-frame buffer of its own.

struct Params {
    width: u32,
    height: u32,
    radius: u32,
    _pad: u32,
    wide: vec4<f32>, // .xyz used, .w padding
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> input: array<f32>;
@group(0) @binding(2) var<storage, read> kernel_buf: array<f32>;  // [2*radius+1]
@group(0) @binding(3) var<storage, read> narrow_buf: array<f32>;
@group(0) @binding(4) var<storage, read_write> result: array<f32>;

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
    let x = gid.x;
    let y = gid.y;
    if x >= params.width || y >= params.height {
        return;
    }

    var sum = vec3<f32>(0.0, 0.0, 0.0);
    let kernel_size = 2u * params.radius + 1u;
    let h_i32 = i32(params.height);
    for (var k = 0u; k < kernel_size; k++) {
        let dy = i32(k) - i32(params.radius);
        let sy = u32(clamp(i32(y) + dy, 0i, h_i32 - 1i));
        let idx = (sy * params.width + x) * 3u;
        let w = kernel_buf[k];
        sum.x += w * input[idx];
        sum.y += w * input[idx + 1u];
        sum.z += w * input[idx + 2u];
    }

    let base = (y * params.width + x) * 3u;
    for (var c = 0u; c < 3u; c++) {
        result[base + c] = mix(narrow_buf[base + c], sum[c], params.wide[c]);
    }
}
