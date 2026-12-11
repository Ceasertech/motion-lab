import { palette, range, toggle, type EffectDef } from "./core";

const shader = (id: string, name: string, blurb: string, controls: EffectDef["controls"], frag: string): EffectDef => ({
  id,
  name,
  category: "Shaders",
  kind: "shader",
  blurb,
  controls,
  frag,
});

export const SHADER_EFFECTS: EffectDef[] = [
  shader(
    "plasma",
    "Plasma",
    "Classic demo-scene plasma: overlapping waves mixed into flowing colour. The pointer bends it.",
    [palette(), range("speed", "Speed", 0, 3, 0.05, 1), range("scale", "Scale", 0.5, 8, 0.1, 3)],
    `vec3 effect(vec2 uv, vec2 p) {
      float t = uTime * u_speed;
      vec2 m = (uMouse.xy * 2.0 - 1.0) * vec2(uRes.x / uRes.y, 1.0);
      p *= u_scale;
      float v = sin(p.x + t) + sin(p.y * 1.3 - t * 0.8) + sin(length(p - m * u_scale) * 1.6 - t * 1.4) + sin(length(p + vec2(sin(t * 0.3), cos(t * 0.4)) * 2.0) * 1.2);
      return pal(v * 0.25 + t * 0.05);
    }`,
  ),
  shader(
    "aurora",
    "Aurora",
    "Northern lights: curtains of light folding over a starry sky.",
    [range("speed", "Speed", 0, 2, 0.05, 0.5), range("intensity", "Brightness", 0.2, 2, 0.05, 1), toggle("stars", "Stars", true)],
    `vec3 effect(vec2 uv, vec2 p) {
      float t = uTime * u_speed;
      vec3 col = mix(vec3(0.01, 0.02, 0.06), vec3(0.02, 0.05, 0.12), uv.y);
      if (u_stars > 0.5) col += vec3(step(0.997, hash(floor(uv * uRes / 2.0))) * 0.8);
      for (int i = 0; i < 4; i++) {
        float fi = float(i);
        float x = p.x * (1.2 + fi * 0.3) + t * (0.2 + fi * 0.05);
        float curtain = fbm(vec2(x, fi * 3.1 + t * 0.2)) * 0.9 + 0.15 * fi;
        float d = p.y - curtain + 0.2;
        float band = exp(-d * d * 18.0) * smoothstep(-0.6, 0.6, p.y + 0.3);
        float rays = 0.6 + 0.4 * noise(vec2(x * 8.0, t));
        vec3 c = mix(vec3(0.1, 1.0, 0.55), vec3(0.55, 0.3, 1.0), fi / 3.0 + 0.3 * sin(t + fi));
        col += c * band * rays * 0.5 * u_intensity;
      }
      return col;
    }`,
  ),
  shader(
    "lava-lamp",
    "Lava lamp",
    "Metaballs: blobs of wax that merge and pinch apart. One blob follows the pointer.",
    [palette("fire"), range("count", "Blobs", 2, 12, 1, 7), range("speed", "Speed", 0, 2, 0.05, 0.5), range("size", "Blob size", 0.05, 0.4, 0.01, 0.16)],
    `vec3 effect(vec2 uv, vec2 p) {
      float t = uTime * u_speed;
      float f = 0.0;
      for (int i = 0; i < 12; i++) {
        if (float(i) >= u_count) break;
        float fi = float(i);
        vec2 c = vec2(sin(t * (0.5 + fi * 0.13) + fi * 2.1) * 1.1, sin(t * (0.37 + fi * 0.09) + fi * 1.3) * 0.75);
        f += u_size * u_size / dot(p - c, p - c);
      }
      vec2 m = (uMouse.xy * 2.0 - 1.0) * vec2(uRes.x / uRes.y, 1.0);
      if (uMouse.w > 0.5) f += u_size * u_size * 1.2 / dot(p - m, p - m);
      float edge = smoothstep(0.9, 1.1, f);
      vec3 bg = vec3(0.04, 0.02, 0.05) + 0.05 * pal(uv.y);
      return mix(bg, pal(0.15 + f * 0.08) * (0.8 + 0.2 * smoothstep(1.0, 3.0, f)), edge);
    }`,
  ),
  shader(
    "smoke",
    "Domain-warp smoke",
    "Noise folded through itself three times, giving marbled smoke that never repeats.",
    [palette("ice"), range("speed", "Speed", 0, 2, 0.05, 0.35), range("warp", "Warp", 0, 6, 0.1, 3)],
    `vec3 effect(vec2 uv, vec2 p) {
      float t = uTime * u_speed;
      vec2 m = uMouse.xy - 0.5;
      vec2 q = vec2(fbm(p * 1.4 + t * 0.3), fbm(p * 1.4 + vec2(5.2, 1.3) - t * 0.2));
      vec2 r = vec2(fbm(p * 1.4 + u_warp * q + vec2(1.7, 9.2) + t * 0.15 + m), fbm(p * 1.4 + u_warp * q + vec2(8.3, 2.8)));
      float f = fbm(p * 1.4 + u_warp * r);
      vec3 col = pal(f * 0.9 + length(q) * 0.3);
      return col * (0.25 + f * f * 1.4) + 0.15 * length(r) * pal(0.6);
    }`,
  ),
  shader(
    "voronoi",
    "Living cells",
    "Voronoi cells drifting like tissue under a microscope. The cell under the pointer lights up.",
    [palette("brand"), range("density", "Cells", 2, 14, 0.5, 6), range("speed", "Speed", 0, 2, 0.05, 0.5), toggle("edges", "Membranes", true)],
    `vec3 effect(vec2 uv, vec2 p) {
      float t = uTime * u_speed;
      vec2 g = p * u_density;
      vec2 mg = ((uMouse.xy * 2.0 - 1.0) * vec2(uRes.x / uRes.y, 1.0)) * u_density;
      vec2 cell = floor(g), f = fract(g);
      float d1 = 8.0, d2 = 8.0; vec2 id = vec2(0.0);
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 o = vec2(float(i), float(j));
        vec2 h = hash2(cell + o);
        vec2 pt = o + 0.5 + 0.4 * sin(t + 6.2831 * h);
        float d = length(pt - f);
        if (d < d1) { d2 = d1; d1 = d; id = cell + o; } else if (d < d2) { d2 = d; }
      }
      vec3 col = pal(hash(id)) * (0.35 + 0.65 * (1.0 - d1));
      if (u_edges > 0.5) col *= smoothstep(0.0, 0.08, d2 - d1);
      if (uMouse.w > 0.5 && length(floor(mg) - floor(g)) < 0.5) col += 0.12;
      return col;
    }`,
  ),
  shader(
    "caustics",
    "Pool caustics",
    "Light dancing on the floor of a swimming pool.",
    [range("speed", "Speed", 0, 2, 0.05, 0.6), range("scale", "Ripple size", 1, 10, 0.1, 4), { key: "tint", label: "Water", type: "choice", options: ["pool", "lagoon", "night"], value: "pool" }],
    `vec3 effect(vec2 uv, vec2 p) {
      float t = uTime * u_speed + 23.0;
      vec2 q = mod(p * u_scale * 1.2, 6.2831) - 250.0;
      vec2 i = q;
      float c = 1.0;
      for (int n = 0; n < 5; n++) {
        float tt = t * (1.0 - (3.5 / float(n + 1)));
        i = q + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
        c += 1.0 / length(vec2(q.x / (sin(i.x + tt) / 0.005), q.y / (cos(i.y + tt) / 0.005)));
      }
      c /= 5.0;
      c = 1.17 - pow(c, 1.4);
      float light = pow(abs(c), 8.0);
      vec3 water = u_tint < 0.5 ? vec3(0.0, 0.35, 0.55) : u_tint < 1.5 ? vec3(0.0, 0.42, 0.4) : vec3(0.02, 0.06, 0.2);
      return water + vec3(light) * vec3(0.8, 0.95, 1.0);
    }`,
  ),
  shader(
    "tunnel",
    "Tunnel",
    "An endless tunnel rushing toward you. Move the pointer to look around.",
    [palette(), range("speed", "Speed", 0, 4, 0.05, 1.2), range("twist", "Twist", -2, 2, 0.05, 0.4), range("rings", "Rings", 2, 20, 1, 8)],
    `vec3 effect(vec2 uv, vec2 p) {
      p -= (uMouse.xy - 0.5) * 0.6;
      float r = length(p);
      float a = atan(p.y, p.x);
      float t = uTime * u_speed;
      float z = 0.6 / r + t;
      float ang = a / 3.14159 * u_rings + z * u_twist;
      float check = step(0.5, fract(z * 0.5)) * 0.6 + step(0.5, fract(ang)) * 0.4;
      vec3 col = pal(z * 0.05 + check * 0.2) * (0.35 + check * 0.65);
      return col * smoothstep(0.0, 0.6, r);
    }`,
  ),
  shader(
    "kaleidoscope",
    "Kaleidoscope",
    "Noise folded into mirrored slices, slowly turning.",
    [palette(), range("slices", "Slices", 3, 16, 1, 8), range("speed", "Speed", 0, 2, 0.05, 0.4), range("zoom", "Zoom", 0.5, 4, 0.1, 1.6)],
    `vec3 effect(vec2 uv, vec2 p) {
      float t = uTime * u_speed;
      float a = atan(p.y, p.x) + t * 0.2;
      float r = length(p);
      float seg = 6.2831 / u_slices;
      a = mod(a, seg);
      a = abs(a - seg * 0.5);
      vec2 q = vec2(cos(a), sin(a)) * r * u_zoom;
      q += (uMouse.xy - 0.5);
      float f = fbm(q * 2.0 + t * 0.3);
      float g = fbm(q * 4.0 - t * 0.2 + f);
      return pal(f + g * 0.5 + t * 0.05) * (0.4 + g);
    }`,
  ),
  shader(
    "holo-foil",
    "Holographic foil",
    "Iridescent foil like a trading-card shine. Move the pointer to tilt the light across it.",
    [range("bands", "Bands", 1, 12, 0.5, 5), range("sparkle", "Sparkle", 0, 1, 0.05, 0.5)],
    `vec3 effect(vec2 uv, vec2 p) {
      vec2 tilt = uMouse.w > 0.5 ? uMouse.xy - 0.5 : vec2(sin(uTime * 0.4), cos(uTime * 0.3)) * 0.3;
      float v = dot(p, normalize(vec2(1.0, 0.6))) * u_bands + dot(tilt, vec2(4.0, 3.0)) + fbm(p * 3.0) * 1.5;
      vec3 rainbow = 0.5 + 0.5 * cos(6.2831 * (v * 0.2 + vec3(0.0, 0.33, 0.67)));
      float sheen = pow(max(0.0, 1.0 - length(p - tilt * 2.5) * 0.7), 3.0);
      float glint = step(1.0 - u_sparkle * 0.02, hash(floor(uv * uRes / 3.0) + floor(uTime * 6.0)));
      return mix(vec3(0.75), rainbow, 0.75) * (0.6 + sheen * 0.8) + glint;
    }`,
  ),
  shader(
    "synthwave",
    "Synthwave",
    "A neon grid racing toward a striped sunset, straight off an 80s album cover.",
    [range("speed", "Speed", 0, 3, 0.05, 1), range("sun", "Sun size", 0.2, 0.8, 0.01, 0.42), toggle("mountains", "Mountains", true)],
    `vec3 effect(vec2 uv, vec2 p) {
      float horizon = 0.0;
      vec3 sky = mix(vec3(0.95, 0.35, 0.55), vec3(0.15, 0.03, 0.3), clamp(p.y * 1.2, 0.0, 1.0));
      vec3 col = sky;
      vec2 sc = vec2(0.0, 0.32);
      float sd = length(p - sc);
      if (sd < u_sun && p.y > horizon) {
        float stripe = step(0.5, fract((p.y - sc.y) * 14.0 + uTime * 0.3)) + step(0.12, p.y - sc.y + 0.25);
        if (stripe > 0.5) col = mix(vec3(1.0, 0.85, 0.3), vec3(1.0, 0.25, 0.55), clamp((sc.y + u_sun - p.y) / (u_sun * 2.0), 0.0, 1.0));
      }
      col += vec3(1.0, 0.3, 0.6) * 0.25 * exp(-sd * 3.0);
      if (u_mountains > 0.5) {
        float m = 0.12 + fbm(vec2(p.x * 2.0, 1.0)) * 0.2;
        if (p.y > horizon && p.y < m) col = mix(vec3(0.08, 0.02, 0.15), vec3(0.3, 0.05, 0.4), p.y / m);
      }
      if (p.y < horizon) {
        float z = 0.4 / (horizon - p.y + 0.001);
        vec2 g = vec2(p.x * z, z + uTime * u_speed * 2.0);
        vec2 gl = abs(fract(g) - 0.5);
        float line = 1.0 - smoothstep(0.0, 0.05, min(gl.x, gl.y));
        col = vec3(0.05, 0.0, 0.1) + vec3(1.0, 0.2, 0.8) * line * clamp(1.5 / z, 0.0, 1.0);
        col += vec3(1.0, 0.3, 0.7) * 0.3 * exp((p.y - horizon) * 8.0);
      }
      return col;
    }`,
  ),
  shader(
    "nebula",
    "Nebula",
    "Glowing gas clouds and star fields drifting through deep space.",
    [palette(), range("speed", "Drift", 0, 1, 0.01, 0.12), range("density", "Gas", 0.2, 2, 0.05, 1)],
    `vec3 effect(vec2 uv, vec2 p) {
      float t = uTime * u_speed;
      vec2 q = p + vec2(t, t * 0.3) + (uMouse.xy - 0.5) * 0.3;
      float n = fbm(q * 1.5 + fbm(q * 2.5 - t));
      float n2 = fbm(q * 3.0 + 7.0);
      vec3 col = vec3(0.005, 0.005, 0.02);
      col += pal(n + 0.2) * pow(n, 2.5) * 2.4 * u_density;
      col += pal(n2 + 0.6) * pow(n2, 4.0) * 1.5 * u_density;
      float s = hash(floor(uv * uRes / 1.5));
      col += vec3(step(0.996, s)) * (0.6 + 0.4 * sin(uTime * 3.0 + s * 50.0));
      return col;
    }`,
  ),
  shader(
    "ripples",
    "Ripples",
    "Rings spreading from the pointer and from raindrops, interfering where they cross.",
    [palette("ice"), range("freq", "Ring spacing", 5, 60, 1, 24), range("speed", "Speed", 0, 4, 0.05, 1.5)],
    `vec3 effect(vec2 uv, vec2 p) {
      float t = uTime * u_speed;
      vec2 m = (uMouse.xy * 2.0 - 1.0) * vec2(uRes.x / uRes.y, 1.0);
      float h = 0.0;
      for (int i = 0; i < 4; i++) {
        float fi = float(i);
        vec2 c = vec2(sin(fi * 7.3 + floor(t * 0.3 + fi * 0.25) * 3.7), cos(fi * 3.1 + floor(t * 0.3 + fi * 0.25) * 5.3)) * 0.8;
        float d = length(p - c);
        float age = fract(t * 0.3 + fi * 0.25);
        h += sin(d * u_freq - t * 4.0) * exp(-d * 2.0) * (1.0 - age);
      }
      float dm = length(p - m);
      h += sin(dm * u_freq - t * 5.0) * exp(-dm * 1.5) * 1.4;
      return pal(0.5 + h * 0.15) * (0.4 + 0.4 * h);
    }`,
  ),
  shader(
    "chrome",
    "Liquid chrome",
    "Molten metal reflecting a studio sky, rippling as it flows.",
    [range("speed", "Speed", 0, 2, 0.05, 0.4), range("detail", "Detail", 0.5, 5, 0.1, 2), toggle("gold", "Gold", false)],
    `vec3 effect(vec2 uv, vec2 p) {
      float t = uTime * u_speed;
      vec2 q = p * u_detail + (uMouse.xy - 0.5);
      float h = fbm(q + fbm(q * 1.5 + t) + t * 0.3);
      vec2 grad = vec2(fbm(q + vec2(0.02, 0.0) + fbm(q * 1.5 + t) + t * 0.3) - h, fbm(q + vec2(0.0, 0.02) + fbm(q * 1.5 + t) + t * 0.3) - h) * 40.0;
      vec3 n = normalize(vec3(-grad, 1.0));
      float sky = n.y * 0.5 + 0.5;
      vec3 env = mix(vec3(0.08), vec3(0.95), smoothstep(0.35, 0.65, sky)) + vec3(0.3) * pow(max(0.0, n.x), 8.0);
      if (u_gold > 0.5) env *= vec3(1.0, 0.78, 0.4);
      return env;
    }`,
  ),
  shader(
    "topo",
    "Topographic map",
    "Contour lines over shifting terrain, like a living survey map.",
    [range("lines", "Contours", 4, 40, 1, 16), range("speed", "Speed", 0, 1, 0.01, 0.1), toggle("dark", "Dark map", false)],
    `vec3 effect(vec2 uv, vec2 p) {
      float t = uTime * u_speed;
      float h = fbm(p * 1.3 + vec2(t, -t * 0.7)) + 0.3 * fbm(p * 3.0 - t);
      float v = h * u_lines;
      float line = 1.0 - smoothstep(0.0, 0.08, abs(fract(v) - 0.5) - 0.42);
      float major = 1.0 - smoothstep(0.0, 0.1, abs(fract(v / 5.0) - 0.5) - 0.48);
      vec3 paper = u_dark > 0.5 ? vec3(0.04, 0.06, 0.07) : vec3(0.94, 0.91, 0.84);
      vec3 ink = u_dark > 0.5 ? vec3(0.35, 0.85, 0.7) : vec3(0.42, 0.28, 0.18);
      return mix(paper, ink, clamp(line * 0.6 + major * 0.9, 0.0, 1.0));
    }`,
  ),
  shader(
    "julia",
    "Julia fractal",
    "A Julia set: the pointer picks the formula's constant, so every position is a different fractal.",
    [palette(), range("zoom", "Zoom", 0.5, 4, 0.05, 1.2), range("iter", "Detail", 20, 120, 1, 80)],
    `vec3 effect(vec2 uv, vec2 p) {
      vec2 c = uMouse.w > 0.5 ? (uMouse.xy * 2.0 - 1.0) * vec2(1.0, 0.9) : vec2(-0.75 + 0.1 * sin(uTime * 0.3), 0.15 + 0.1 * cos(uTime * 0.23));
      vec2 z = p / u_zoom * 1.4;
      float n = 0.0;
      for (int i = 0; i < 120; i++) {
        if (float(i) >= u_iter) break;
        z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
        if (dot(z, z) > 16.0) break;
        n += 1.0;
      }
      if (n >= u_iter) return vec3(0.02);
      float sm = n - log2(log2(dot(z, z))) + 4.0;
      return pal(sm * 0.03 + uTime * 0.03) * (0.4 + 0.6 * sm / u_iter);
    }`,
  ),
  shader(
    "flames",
    "Flames",
    "A fire licking upward, built from rising noise.",
    [range("height", "Flame height", 0.3, 2, 0.05, 1), range("speed", "Speed", 0.2, 3, 0.05, 1.2), { key: "fuel", label: "Fuel", type: "choice", options: ["wood", "gas", "magic"], value: "wood" }],
    `vec3 effect(vec2 uv, vec2 p) {
      float t = uTime * u_speed;
      vec2 q = vec2(p.x * 1.6, uv.y);
      float n = fbm(vec2(q.x * 3.0, q.y * 4.0 - t * 2.0));
      float shape = 1.0 - uv.y / (0.55 * u_height) - abs(p.x) * 0.7;
      float f = clamp(shape + n * 0.6 - 0.3, 0.0, 1.0);
      f = pow(f, 1.5);
      vec3 c = u_fuel < 0.5 ? vec3(1.6, 0.55, 0.1) : u_fuel < 1.5 ? vec3(0.3, 0.6, 1.6) : vec3(1.2, 0.3, 1.5);
      return c * f + vec3(1.0, 0.9, 0.6) * pow(f, 4.0);
    }`,
  ),
  shader(
    "halftone",
    "Halftone waves",
    "Printed halftone dots swelling and shrinking with a wave, like a moving comic panel.",
    [palette("brand"), range("cell", "Dot spacing", 6, 40, 1, 14), range("speed", "Speed", 0, 3, 0.05, 1)],
    `vec3 effect(vec2 uv, vec2 p) {
      vec2 px = uv * uRes;
      vec2 cell = floor(px / u_cell);
      vec2 f = fract(px / u_cell) - 0.5;
      vec2 cp = (cell * u_cell + u_cell * 0.5) / uRes.y;
      vec2 m = uMouse.xy * vec2(uRes.x / uRes.y, 1.0);
      float v = 0.5 + 0.5 * sin(length(cp - m) * 10.0 - uTime * u_speed * 3.0);
      float r = 0.08 + v * 0.42;
      float dot_ = 1.0 - smoothstep(r - 0.06, r, length(f));
      return mix(vec3(0.95, 0.93, 0.88), pal(v), dot_);
    }`,
  ),
  shader(
    "moire",
    "Moiré",
    "Two sets of rings slightly out of step create shimmering interference patterns.",
    [range("rings", "Ring count", 10, 120, 1, 60), range("offset", "Offset", 0, 1, 0.01, 0.25), toggle("color", "Colour", true)],
    `vec3 effect(vec2 uv, vec2 p) {
      vec2 a = vec2(sin(uTime * 0.3), cos(uTime * 0.23)) * u_offset;
      vec2 b = uMouse.w > 0.5 ? (uMouse.xy * 2.0 - 1.0) * vec2(uRes.x / uRes.y, 1.0) : -a;
      float r1 = step(0.5, fract(length(p - a) * u_rings * 0.5));
      float r2 = step(0.5, fract(length(p - b) * u_rings * 0.5));
      float v = abs(r1 - r2);
      if (u_color > 0.5) return v * (0.5 + 0.5 * cos(6.2831 * (length(p) * 0.3 + uTime * 0.05 + vec3(0.0, 0.33, 0.67))));
      return vec3(v);
    }`,
  ),
];
