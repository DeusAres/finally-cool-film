// The video trial's second half (web/video.js): what depends on the final cut, laid on the developed clip by WebGL2, live and in the saved file alike.
// The lens's light loss, the flicker and the leaks are changes of the light that reached the film, not of the picture: laid over it as a shade they turned
// the whites grey (Noritsu, light tones in the corners: 11 of 255 under the film's own). So each pixel goes back through the film's own answer to light
// (`answer`: the stock and scanner's grey at each exposure, measured on the engine), the light is changed, and it comes forward again.
import { LENS_CONST } from './lens.js';

const MARKS = 48, N = 256, EV0 = -9, EV1 = 8;   // the most marks a frame can carry; the tables' size and the exposures they span
const VERT = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0, 1); }`;
const FRAG = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D pic; uniform highp sampler2D tab; uniform vec2 full, org, size; uniform bool up, plain;
uniform vec3 lens; uniform float ev; uniform vec4 glow; uniform int count; uniform vec4 ma[${MARKS}], mb[${MARKS}];
out vec4 o;
const float CA_MAX = ${LENS_CONST.CA_MAX.toFixed(7)}, BLUE = ${LENS_CONST.CA_BLUE_K.toFixed(3)}, VIG = ${LENS_CONST.VIG_MAX.toFixed(3)}, T = ${LENS_CONST.VIG_T.toFixed(3)}, KNEE = ${LENS_CONST.VIG_KNEE.toFixed(3)}, N = ${N}.0, E0 = ${EV0.toFixed(1)}, E1 = ${EV1.toFixed(1)};
vec3 look(vec3 x, int row) { vec3 r; for (int c = 0; c < 3; c++) { float f = clamp(x[c], 0.0, 1.0) * (N - 1.0); int i = int(f); r[c] = mix(texelFetch(tab, ivec2(i, row), 0)[c], texelFetch(tab, ivec2(min(i + 1, int(N) - 1), row), 0)[c], fract(f)); } return r; }
void main() {
  vec2 p = vec2(gl_FragCoord.x, up ? size.y - gl_FragCoord.y : gl_FragCoord.y);
  if (plain) { o = texture(pic, (org + p) / full); return; }
  vec2 d = p - size * 0.5; float r = length(d), R = length(size) * 0.5, u = r / R;
  float q = 1.0 + u * T * u * T, q1 = 1.0 + T * T, cov = mix((1.0 - 1.0 / (q * q)) / (1.0 - 1.0 / (q1 * q1)), smoothstep(KNEE, 1.0, u), lens.z);
  vec2 off = r > 0.5 ? d / r * lens.x * CA_MAX * R * cov : vec2(0), at = org + p;
  vec3 c = vec3(texture(pic, (at + off) / full).r, texture(pic, at / full).g, texture(pic, (at - off * BLUE) / full).b);
  vec2 e = vec2(glow.x < 0.5 ? p.x : size.x - p.x, p.y - glow.y * size.y) / size.y;
  vec3 leak = glow.z * (exp(-e.x * 5.0 - e.y * e.y * 2.5) * vec3(1.0, 0.3, 0.07) + glow.w * vec3(1.0, 0.75, 0.5));
  if (lens.y > 0.0 || ev != 0.0 || glow.z > 0.0) {
    vec3 light = exp2(mix(vec3(E0), vec3(E1), look(c, 0))), more = light * (1.0 - VIG * lens.y * cov) * exp2(ev) + leak;
    vec3 was = look((log2(light) - E0) / (E1 - E0), 1), now = look((log2(more) - E0) / (E1 - E0), 1);
    c += now - was;   // the change alone: what the table rounds stays out
  }
  for (int i = 0; i < count; i++) {
    vec4 a = ma[i], b = mb[i]; float v;
    if (b.w > 0.5) v = clamp(a.z + 0.5 - abs(p.x - a.x), 0.0, 1.0);
    else { vec2 k = p - a.xy; v = clamp((1.0 - length(vec2(b.x * k.x + b.y * k.y, b.x * k.y - b.y * k.x) / a.zw)) * min(a.z, a.w) / 1.5 + 0.5, 0.0, 1.0); }
    c = mix(c, vec3(238.0 / 255.0), v * b.z);
  }
  o = vec4(clamp(c, 0.0, 1.0), 1);
}`;

/** The answer to light as the shader's table: [{ ev, rgb (0..1) }], ev rising -> row 0: picture level -> exposure, row 1: exposure -> picture level. */
function tableOf(answer) {
  const t = new Float32Array(N * 2 * 4), at = (f) => { let i = 0; while (i < answer.length - 2 && answer[i + 1].ev < f) i++; return [answer[i], answer[i + 1]]; };
  for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) {
    const x = i / (N - 1); let k = 0, top = 0;
    while (k < answer.length - 2 && (top = Math.max(top, answer[k + 1].rgb[c])) < x) k++;
    const a = answer[k], b = answer[k + 1], f = b.rgb[c] > a.rgb[c] ? Math.min(1, Math.max(0, (x - a.rgb[c]) / (b.rgb[c] - a.rgb[c]))) : 0;
    t[4 * i + c] = (a.ev + f * (b.ev - a.ev) - EV0) / (EV1 - EV0);
    const e = EV0 + x * (EV1 - EV0), [p, q] = at(e);
    t[4 * (N + i) + c] = p.rgb[c] + Math.min(1, Math.max(0, (e - p.ev) / (q.ev - p.ev))) * (q.rgb[c] - p.rgb[c]);
  }
  return t;
}
/** The exposures `answer` is measured at. */
export const ANSWER_EV = Array.from({ length: 35 }, (_, i) => EV0 + i * (EV1 - EV0) / 34);

export function createFinish(canvas = new OffscreenCanvas(2, 2)) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('Qui manca WebGL2');
  const prog = gl.createProgram();
  for (const [kind, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(kind); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog); gl.useProgram(prog);
  const U = new Proxy({}, { get: (o, k) => (o[k] ??= gl.getUniformLocation(prog, k)) });
  const tex = (unit, filter) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [['MIN_FILTER', filter], ['MAG_FILTER', filter], ['WRAP_S', gl.CLAMP_TO_EDGE], ['WRAP_T', gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${k}`], v); };
  tex(1, gl.NEAREST); tex(0, gl.LINEAR);
  gl.uniform1i(U.pic, 0); gl.uniform1i(U.tab, 1);
  return {
    canvas,
    answer(a) { gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, N, 2, 0, gl.RGBA, gl.FLOAT, tableOf(a)); gl.activeTexture(gl.TEXTURE0); },
    /** `src` (a W x H picture or video) cut to { x, y, w, h } whole px, with the frame's own { lens, ev, glow, marks }; `up`: for the screen (readPixels
     * reads from the bottom). `fx` null: the picture alone. */
    draw(src, W, H, cut, fx, up) {
      if (canvas.width !== cut.w || canvas.height !== cut.h) { canvas.width = cut.w; canvas.height = cut.h; }
      gl.viewport(0, 0, cut.w, cut.h);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.uniform2f(U.full, W, H); gl.uniform2f(U.org, cut.x, cut.y); gl.uniform2f(U.size, cut.w, cut.h); gl.uniform1i(U.up, up ? 1 : 0); gl.uniform1i(U.plain, fx ? 0 : 1);
      if (fx) {
        const m = fx.marks.slice(0, MARKS), a = new Float32Array(MARKS * 4), b = new Float32Array(MARKS * 4);
        m.forEach((k, i) => { a.set(k.scratch ? [k.x, 0, k.r, 0] : [k.x, k.y, k.rx, k.ry], 4 * i); b.set(k.scratch ? [0, 0, k.v, 1] : [Math.cos(k.a), Math.sin(k.a), k.v, 0], 4 * i); });
        gl.uniform3f(U.lens, fx.lens.ca, fx.lens.vignette, fx.lens.falloff); gl.uniform1f(U.ev, fx.ev); gl.uniform4f(U.glow, ...fx.glow);
        gl.uniform1i(U.count, m.length); gl.uniform4fv(U.ma, a); gl.uniform4fv(U.mb, b);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    /** The last picture drawn (not `up`), rows from the top. */
    read(out) { gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, out); return out; },
    close() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
