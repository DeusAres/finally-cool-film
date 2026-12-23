// Separable Gaussian blur, vertical pass that ADDS `scale` x the blurred value into `output` (wgpu_backend.rs `blur_add_job`).
// The horizontal pass is `gaussian_blur_h.wgsl` (same uniform buffer, without the scale).

struct Params {
    width: u32,
    height: u32,
    radius: u32,
    _pad: u32,
    scale: vec4<f32>,   // per channel
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> input: array<f32>;
@group(0) @binding(2) var<storage, read> kernel_buf: array<f32>;  // [2*radius+1]
@group(0) @binding(3) var<storage, read_write> output: array<f32>;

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
        let sy_signed = i32(y) + dy;
        let sy = u32(clamp(sy_signed, 0i, h_i32 - 1i));
        let idx = (sy * params.width + x) * 3u;
        sum += kernel_buf[k] * vec3<f32>(input[idx], input[idx + 1u], input[idx + 2u]);
    }

    sum *= params.scale.xyz;
    let out_idx = (y * params.width + x) * 3u;
    output[out_idx] += sum.x;
    output[out_idx + 1u] += sum.y;
    output[out_idx + 2u] += sum.z;
}
