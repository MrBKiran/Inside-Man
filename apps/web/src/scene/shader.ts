/** The night crossing: sky, far shore, three harbour lamps and their light on moving water. */
export const VERTEX = `
attribute vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }
`;

export const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform float time;
uniform float horizon;
uniform float storm;
uniform float dawn;
uniform float dark;
uniform vec3 tint;
uniform vec3 flare; // how brightly each lamp burns
uniform vec2 harbour; // where the middle lamp sits and how far apart they are

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}

vec3 lampColor(int i) {
  if (i == 0) return vec3(0.96, 0.70, 0.21);
  if (i == 1) return vec3(0.39, 0.66, 1.00);
  return vec3(0.37, 0.81, 0.56);
}

vec3 sky(vec2 uv, float aspect) {
  float h = max(uv.y - horizon, 0.0) / (1.0 - horizon);
  vec3 top = mix(vec3(0.012, 0.030, 0.055), vec3(0.10, 0.16, 0.30), dawn);
  vec3 low = mix(vec3(0.060, 0.150, 0.210), vec3(0.95, 0.55, 0.36), dawn);
  vec3 col = mix(low, top, pow(h, 0.55));
  col += tint * 0.30 * exp(-h * 4.0);

  // cloud banks drifting across
  float cloud = fbm(vec2(uv.x * aspect * 2.2 + time * 0.015, uv.y * 6.0 - time * 0.004));
  col = mix(col, col * 0.45, smoothstep(0.45, 0.85, cloud) * (0.55 + 0.45 * storm) * (1.0 - dawn * 0.6));

  // stars
  vec2 cell = floor(gl_FragCoord.xy / 2.0);
  float star = step(0.9965, hash(cell)) * (0.5 + 0.5 * sin(time * 1.3 + hash(cell + 7.0) * 40.0));
  col += star * smoothstep(0.12, 0.6, h) * (1.0 - smoothstep(0.4, 0.7, cloud)) * (1.0 - storm) * (1.0 - dawn) * 0.8;

  return col;
}

void main() {
  vec2 uv = gl_FragCoord.xy / size;
  float aspect = size.x / size.y;
  vec3 col;

  // headlands at both ends of the horizon
  float ridge = horizon + (0.012 + 0.075 * fbm(vec2(uv.x * aspect * 3.0, 2.0))) *
    (smoothstep(0.34, 0.0, uv.x) + smoothstep(0.70, 1.0, uv.x)) + 0.006 * fbm(vec2(uv.x * aspect * 14.0, 5.0));

  if (uv.y > horizon) {
    col = sky(uv, aspect);
    vec2 moon = vec2((uv.x - 0.66) * aspect, uv.y - (horizon + (1.0 - horizon) * 0.55));
    float m = length(moon);
    col += vec3(0.75, 0.83, 0.86) * (smoothstep(0.030, 0.027, m) * 0.8 + exp(-m * 13.0) * 0.2) *
      (1.0 - dawn) * (1.0 - storm * 0.7);
    // a lighthouse sweeping from the left headland
    vec2 from = vec2((uv.x - 0.07) * aspect, uv.y - (horizon + 0.075));
    float angle = atan(from.y, from.x);
    float sweep = 0.5 + 0.55 * sin(time * 0.35);
    float beam = exp(-pow((angle - sweep * 0.9 + 0.15) * 16.0, 2.0)) * exp(-length(from) * 2.2);
    col += vec3(0.80, 0.86, 0.78) * beam * 0.22 * (1.0 - dawn);
    col += vec3(1.0, 0.92, 0.70) * exp(-length(from) * 90.0) * 0.9;
    if (uv.y < ridge) col = mix(vec3(0.010, 0.025, 0.038), vec3(0.09, 0.08, 0.10), dawn);
  } else {
    float depth = 0.09 / (horizon - uv.y + 0.012);
    float chop = 1.0 + storm * 2.2;
    float wave = fbm(vec2(uv.x * aspect * depth * 9.0 + time * 0.12, depth * 14.0 - time * 0.55 * chop));
    float ripple = fbm(vec2(uv.x * aspect * depth * 30.0 - time * 0.2, depth * 40.0 + time * 0.9));
    float surface = (wave - 0.5) + (ripple - 0.5) * 0.5;

    vec2 mirrored = vec2(uv.x + surface * 0.05 * chop, horizon + (horizon - uv.y) * 0.8 + surface * 0.08);
    col = sky(clamp(mirrored, 0.0, 1.0), aspect) * 0.55;
    col = mix(col, vec3(0.008, 0.028, 0.045), smoothstep(0.0, horizon, horizon - uv.y) * 0.75);
    col += vec3(0.10, 0.22, 0.27) * smoothstep(0.08, 0.35, surface) * (0.5 + storm * 0.5);

    // moonlight on the water
    float path = exp(-abs((uv.x - 0.66) * aspect + surface * 0.20) * (14.0 + depth * 3.0));
    col += vec3(0.32, 0.42, 0.46) * path * smoothstep(0.02, 0.30, surface) * (1.0 - dawn) * (1.0 - storm * 0.7);
  }

  // fog lying on the horizon
  float fog = fbm(vec2(uv.x * aspect * 4.0 - time * 0.04, uv.y * 30.0));
  col += mix(vec3(0.12, 0.21, 0.25), vec3(0.5, 0.3, 0.22), dawn) * exp(-abs(uv.y - horizon) * 28.0) * fog * 0.75;

  // harbour lamps and their reflections
  for (int i = 0; i < 3; i++) {
    float power = i == 0 ? flare.x : (i == 1 ? flare.y : flare.z);
    float x = harbour.x + (float(i) - 1.0) * harbour.y;
    vec2 lamp = vec2((uv.x - x) * aspect, uv.y - (horizon + 0.012));
    float d = length(lamp);
    float pulse = 0.9 + 0.1 * sin(time * 2.0 + float(i) * 2.1);
    col += lampColor(i) * (smoothstep(0.0075, 0.004, d) + exp(-d * 55.0) * 0.55 + exp(-d * 11.0) * 0.10 * power) * power * pulse;
    if (uv.y < horizon) {
      float fall = horizon - uv.y;
      float wobble = fbm(vec2(float(i) * 7.0, fall * 90.0 - time * 1.6)) - 0.5;
      float streak = exp(-abs(lamp.x + wobble * (0.010 + fall * 0.16)) * (110.0 - min(fall * 200.0, 75.0)));
      float broken = smoothstep(0.30, 0.75, fbm(vec2(uv.x * 25.0, fall * 140.0 - time * 1.2)));
      col += lampColor(i) * streak * broken * exp(-fall * 4.5) * power * 1.5;
    }
  }

  // rain
  if (storm > 0.01) {
    vec2 r = vec2(gl_FragCoord.x * 0.35 + gl_FragCoord.y * 0.09, gl_FragCoord.y * 0.018 + time * 14.0);
    float drop = step(0.985, noise(vec2(floor(r.x), r.y)));
    col += vec3(0.35, 0.42, 0.48) * drop * storm * 0.35;
  }

  col *= 1.0 - dark * 0.82;
  col *= 1.0 - 0.35 * pow(length((uv - 0.5) * vec2(0.9, 0.8)), 2.0);
  col += (hash(gl_FragCoord.xy + fract(time)) - 0.5) * 0.018;
  gl_FragColor = vec4(col, 1.0);
}
`;
