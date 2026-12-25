// A fractal tree: one rule, repeated. Every branch grows a few smaller ones, each leaning a little from the last.
// The 2020 version opened with a damped bounce. Here everything has that bounce: pull a lever, or the tree itself, and it swings and settles.
(() => {
"use strict";
const $ = (s) => document.querySelector(s), canvas = $("#tree"), desk = $("#desk"), form = $("#levers"), hint = $("#hint");
const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
if (!gl) { $("#sorry").hidden = false; desk.hidden = true; hint.hidden = true; return; }
const HDR = !!gl.getExtension("EXT_color_buffer_float"), calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k, smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const lin = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2), mix3 = (a, b, k) => a.map((v, i) => mix(v, b[i], k));

/* ---------- what the levers say ---------- */
const KINDS = {
  Cherry: { forks: 2, levels: 11, angle: 27, length: 81, round: 100, twist: 104, droop: 6, wild: 55, leaves: 100, size: 52, tint: 0, trunk: 58, season: 12, time: 17.2, wind: 26, look: 0 },
  Maple: { forks: 3, levels: 7, angle: 36, length: 76, round: 100, twist: 62, droop: -14, wild: 48, leaves: 92, size: 62, tint: 0, trunk: 62, season: 63, time: 16.6, wind: 30, look: 0 },
  Willow: { forks: 2, levels: 11, angle: 24, length: 87, round: 100, twist: 97, droop: 100, wild: 38, leaves: 100, size: 40, tint: 6, trunk: 66, season: 34, time: 7.6, wind: 42, look: 0 },
  Winter: { forks: 2, levels: 11, angle: 31, length: 80, round: 100, twist: 112, droop: -8, wild: 64, leaves: 80, size: 40, tint: 0, trunk: 60, season: 88, time: 8.2, wind: 18, look: 0 },
  Fern: { forks: 3, levels: 7, angle: 52, length: 78, round: 0, twist: 0, droop: 12, wild: 0, leaves: 70, size: 40, tint: -30, trunk: 34, season: 37, time: 7, wind: 20, look: 2 },
  Lightning: { forks: 2, levels: 11, angle: 29, length: 82, round: 100, twist: 137, droop: -10, wild: 85, leaves: 34, size: 26, tint: 0, trunk: 26, season: 37, time: 23, wind: 16, look: 1 },
  "The first one": { forks: 2, levels: 10, angle: 22.5, length: 80, round: 0, twist: 0, droop: 0, wild: 0, leaves: 0, size: 30, tint: 0, trunk: 12, season: 12, time: 12, wind: 0, look: 3 },
};
const set = { ...KINDS.Cherry }, now = { ...set }, speed = {}, DEEPEST = { 2: 11, 3: 7, 4: 6, 5: 5 };
const BOUNCY = ["angle", "length", "round", "twist", "droop", "wild", "trunk", "size"], SLOW = ["leaves", "tint", "season", "time", "wind"];
for (const k of BOUNCY) speed[k] = 0;
const SEASONS = ["Spring", "Summer", "Autumn", "Winter"], seasonOf = (v) => SEASONS[Math.floor((((v % 100) + 100) % 100) / 25)];
const say = {
  season: seasonOf, levels: () => (Math.min(set.levels, DEEPEST[set.forks])).toFixed(0),
  time: (v) => { const h = Math.floor(v) % 24, m = Math.floor((v % 1) * 60); return new Date(2020, 0, 1, h, m).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); },
};
function read() {
  for (const el of form.elements) { if (!el.name) continue; const v = set[el.name]; el.value = v; if (el.type !== "range") continue; el.style.setProperty("--at", `${((v - el.min) / (el.max - el.min)) * 100}%`); const text = say[el.name] ? say[el.name](v) : `${Math.round(v * 10) / 10}${el.dataset.unit ?? ""}`; el.closest("label").querySelector("output").textContent = text; el.setAttribute("aria-valuetext", text); }
  const name = Object.keys(KINDS).find((k) => Object.keys(set).every((p) => KINDS[k][p] === set[p])); document.querySelectorAll("#kinds button").forEach((b) => b.setAttribute("aria-pressed", b.textContent === name));
  document.documentElement.style.setProperty("--h", { Spring: 350, Summer: 155, Autumn: 45, Winter: 262 }[seasonOf(set.season)]);
}
let grown = 0, saved = 0;
const link = () => `${location.pathname}#${Object.entries(set).map(([k, v]) => `${k}=${Math.round(v * 10) / 10}`).join("&")}`;
function change(v, regrow) { const f = set.forks; Object.assign(set, v); if (regrow || set.forks !== f) grown = regrow ? 0 : 1.2; read(); clearTimeout(saved); saved = setTimeout(() => history.replaceState(null, "", link()), 400); }
new URLSearchParams(location.hash.slice(1)).forEach((v, k) => { const el = form.elements.namedItem(k); if (!el || !(k in set) || !Number.isFinite(+v)) return; set[k] = el.type === "range" ? clamp(+v, +el.min, +el.max) : clamp(Math.round(+v), 0, 3); }); set.forks = Math.round(set.forks);
for (const k of [...BOUNCY, ...SLOW]) now[k] = set[k]; now.angle = 0;

/* ---------- the skeleton: a branch's children always come after it, so one pass does it ---------- */
const MOST = 5500, F = 14, data = new Float32Array(MOST * F), D = new Float32Array(MOST * 6), R = new Float32Array(MOST * 4);
for (let i = 0; i < MOST; i++) for (let k = 0; k < 4; k++) R[i * 4 + k] = hash(i * 4 + k + 1);
const first = (l, f) => (f ** l - 1) / (f - 1);
const tug = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, on: false, tx: 0, ty: 0, tz: 0 };
let count = 1, deepest = 1, high = 5, wide = 3, gust = 0;
function skeleton(t) {
  const f = set.forks, rad = Math.PI / 180, wild = now.wild / 100, round = now.round / 100, s = now.length / 100, w = calm ? 0 : now.wind / 100, droop = now.droop / 100;
  deepest = Math.max(0, Math.ceil(grown) - 1); count = Math.min(MOST, first(deepest + 1, f)); let top = 0.5, side = 0.3;
  const thin = f ** (-1 / 2.15), wx = 0.8, wz = 0.35, blow = w * (0.55 + 0.45 * Math.sin(t * 0.43) * Math.sin(t * 0.19 + 1)) + gust * 0.4;
  for (let l = 0, i = 0; l <= deepest; l++) {
    const born = clamp(grown - l), len0 = 1.7 * s ** l * born * (2 - born), age = smooth(0, 3, grown - l), r0 = Math.max(0.0035, 0.0034 * now.trunk * thin ** l * age + 0.002), r1 = Math.max(0.003, r0 * thin), give = 0.004 + 0.011 * l, tugs = (0.02 + 0.026 * l) * (l ? 1 : 0.6);
    for (const end = first(l + 1, f); i < end && i < count; i++) {
      const o = i * F, q = i * 6, a = R[i * 4], b = R[i * 4 + 1], c = R[i * 4 + 2]; let dx, dy, dz, nx, ny, nz, px = 0, py = 0, pz = 0, ox = 0, oy = 1, oz = 0;
      if (!l) { dx = 0; dy = 1; dz = 0; nx = 1; ny = 0; nz = 0; }
      else {
        const j = (i - 1) % f, p = (i - 1 - j) / f, po = p * F, pq = p * 6, Dx = D[pq], Dy = D[pq + 1], Dz = D[pq + 2], Nx = D[pq + 3], Ny = D[pq + 4], Nz = D[pq + 5], Bx = Dy * Nz - Dz * Ny, By = Dz * Nx - Dx * Nz, Bz = Dx * Ny - Dy * Nx;
        px = data[po + 6]; py = data[po + 7]; pz = data[po + 8];
        // the bend carries on smoothly from the parent
        const cx = data[po] + data[po + 3] * data[po + 12] * 0.42, cy = data[po + 1] + data[po + 4] * data[po + 12] * 0.42, cz = data[po + 2] + data[po + 5] * data[po + 12] * 0.42, cl = Math.hypot(px - cx, py - cy, pz - cz) || 1; ox = (px - cx) / cl; oy = (py - cy) / cl; oz = (pz - cz) / cl;
        const lean = now.angle * rad * (1 + wild * (a - 0.5) * 1.5), fa = lean * (f === 1 ? 0 : (2 * j) / (f - 1) - 1), turn = (j / f) * 6.2832 + now.twist * rad * (1 + wild * (b - 0.5) * 0.7) + (l > 1 ? 0 : 0.4);
        const sf = Math.sin(fa), cf = Math.cos(fa), sl = Math.sin(lean), cL = Math.cos(lean), ct = Math.cos(turn), st = Math.sin(turn), ux = Nx * ct + Bx * st, uy = Ny * ct + By * st, uz = Nz * ct + Bz * st;
        dx = mix(Dx * cf + Nx * sf, Dx * cL + ux * sl, round); dy = mix(Dy * cf + Ny * sf, Dy * cL + uy * sl, round); dz = mix(Dz * cf + Nz * sf, Dz * cL + uz * sl, round);
        nx = mix(Nx * cf - Dx * sf, ux * cL - Dx * sl, round); ny = mix(Ny * cf - Dy * sf, uy * cL - Dy * sl, round); nz = mix(Nz * cf - Dz * sf, uz * cL - Dz * sl, round);
      }
      // weight, wind and whoever is pulling
      const ph = t * (1.1 + l * 0.24) + a * 6.28 + px * 0.6, sway = (0.35 + 0.65 * Math.sin(ph) * Math.sin(ph * 0.37 + 1.3)) * blow * give * 5; dx += wx * sway + tug.x * tugs; dy += -droop * (droop > 0 ? 0.075 : 0.055) * l * (droop < 0 ? 0.6 : 1) + Math.sin(ph * 1.7) * blow * give + tug.y * tugs; dz += wz * sway + tug.z * tugs;
      let k = Math.hypot(dx, dy, dz) || 1; dx /= k; dy /= k; dz /= k; k = nx * dx + ny * dy + nz * dz; nx -= dx * k; ny -= dy * k; nz -= dz * k; k = Math.hypot(nx, ny, nz); if (k < 1e-4) { nx = dy; ny = dz; nz = dx; k = Math.hypot(nx, ny, nz) || 1; }
      D[q] = dx; D[q + 1] = dy; D[q + 2] = dz; D[q + 3] = nx / k; D[q + 4] = ny / k; D[q + 5] = nz / k;
      const len = len0 * (1 + wild * (c - 0.5) * 0.75), ex = px + dx * len, ey = Math.max(0.04, py + dy * len), ez = pz + dz * len;
      data[o] = px; data[o + 1] = py; data[o + 2] = pz; data[o + 3] = ox; data[o + 4] = oy; data[o + 5] = oz; data[o + 6] = ex; data[o + 7] = ey; data[o + 8] = ez; data[o + 9] = r0; data[o + 10] = r1; data[o + 11] = l; data[o + 12] = len; data[o + 13] = R[i * 4 + 3];
      if (ey > top) top = ey; const h = Math.hypot(ex, ez); if (h > side) side = h;
    }
  }
  return [top, side];
}

/* ---------- shaders ---------- */
const COMMON = `#version 300 es
precision highp float; precision highp sampler2DShadow;
uniform mat4 VP, LP; uniform vec3 eye, sunD, sunC, amb, hori, zen, ground, crown; uniform float T, look, night, snow, glowK, wind; uniform vec4 leafy;
float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); } float hi(int i, int k){ uint n = uint(i * 5 + k) * 747796405u + 2891336453u; n = ((n >> ((n >> 28u) + 4u)) ^ n) * 277803737u; n = (n >> 22u) ^ n; return float(n >> 8u) / 16777216.; } float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + vec2(1,1)), f.x), f.y); }
float fb(vec2 p){ return n2(p) * .5 + n2(p * 2.1 + 3.) * .27 + n2(p * 4.3 + 7.) * .15 + n2(p * 8.7) * .08; }
float hill(vec2 p){ float r = length(p); return -.012 * r * r / (1. + r * .03) + (n2(p * .35) - .5) * .5 * smoothstep(.6, 6., r); }
vec3 hue(float a){ return .5 + .5 * cos(6.2832 * (a + vec3(0., .33, .67))); }
vec3 sky(vec3 d){ if (look > 2.5) return vec3(.90, .87, .80); if (look > .5 && look < 1.5) return mix(vec3(.012, .008, .03), vec3(.0015, .001, .006), smoothstep(-.05, .6, d.y));
  float h = max(d.y, 0.); vec3 c = mix(hori, zen, 1. - exp(-h * 3.4)); float s = max(dot(d, sunD), 0.); return c + sunC * (.10 * pow(s, 6.) + .28 * pow(s, 60.)) * (1. - night * .8); }
`;
const SHADE = `uniform sampler2DShadow shade;
float lit(vec3 p, float bias){ vec4 q = LP * vec4(p, 1.); vec3 s = q.xyz * .5 + .5; if (s.x < 0. || s.x > 1. || s.y < 0. || s.y > 1. || s.z > 1.) return 1.; float a = 0.; for (int i = 0; i < 4; i++) a += texture(shade, vec3(s.xy + (vec2(i & 1, i >> 1) - .5) * .0011, s.z - bias)); return a * .25; }
vec3 fog(vec3 c, vec3 p){ if (look > .5 && look < 1.5) return c * exp(-max(0., length(p.xz) - 5.) * .12); float d = length(p - eye) - length(eye); vec3 v = normalize(p - eye); return mix(c, sky(vec3(v.x, max(v.y, .02), v.z)), 1. - exp(-max(0., d) * .045)); }
`;
const BEZ = "vec3 bez(vec3 a, vec3 c, vec3 b, float t){ return mix(mix(a, c, t), mix(c, b, t), t); }\n";
const SRC = {
  branch: [`layout(location=0) in vec2 v; layout(location=1) in vec3 p0; layout(location=2) in vec3 d0; layout(location=3) in vec3 p1; layout(location=4) in vec3 rl; layout(location=5) in vec2 ls; uniform mat4 cam; uniform float px; out vec3 P, N; out vec3 K; ${BEZ}
    void main(){ float t = v.y; vec3 c = p0 + d0 * ls.x * .42, p = bez(p0, c, p1, t), g = normalize(mix(c - p0, p1 - c, t) + vec3(0., 1e-5, 0.)); vec3 s = normalize(cross(g, abs(g.z) < .9 ? vec3(0,0,1) : vec3(1,0,0))), b = cross(s, g);
      float r = mix(rl.x, rl.y, t); if (rl.z < .5) r *= 1. + 1.1 * pow(1. - t, 7.) * (1. + .35 * sin(v.x * 5. + 1.)); N = s * cos(v.x) + b * sin(v.x); r = max(r, px * length(p - eye)); P = p + N * r; K = vec3(rl.z, t * ls.x * 3. + ls.y * 9., v.x); gl_Position = cam * vec4(P, 1.); }`,
    `in vec3 P, N; in vec3 K; out vec4 o; uniform vec3 bark; uniform float tint, levels; ${SHADE}
    void main(){ vec3 n = normalize(N), V = normalize(eye - P); vec3 c;
      if (look > 2.5) { o = vec4(vec3(.035, .03, .045) + .10 * snow, 1.); return; }
      if (look > .5 && look < 1.5) { float k = K.x / max(levels, 1.), f = pow(max(dot(n, V), 0.), 1.4); vec3 h = hue(.43 + tint - k * .27 + .03 * sin(T * .3)); float run = pow(.5 + .5 * sin(K.x * 1.1 + K.y * .3 - T * 3.4), 10.); c = h * (.35 + 1.5 * f) * (.5 + 1.1 * k) + (h + .5) * run * 2.2 * f; o = vec4(fog(c, P), 1.); return; }
      float l = max(dot(n, sunD), 0.) * lit(P, .0022), f = pow(1. - max(dot(n, V), 0.), 3.);
      if (look > 1.5) { vec3 r = reflect(-V, n); float k = K.x / max(levels, 1.); vec3 ir = hue(.55 + tint + dot(n, V) * .55 + k * .3); c = sky(r) * (.35 + .9 * f) + ir * (.10 + .55 * f) * (amb + sunC * .25) + sunC * pow(max(dot(r, sunD), 0.), 90.) * 3.; c += ir * .10 * (1. + night); o = vec4(fog(c, P), 1.); return; }
      float g = fb(vec2(K.z * 1.6 + sin(K.y) * .4, K.y * .55)) , cr = smoothstep(.35, .62, g); vec3 b = bark * (.55 + .75 * cr) * mix(1., 1.25, min(K.x / 9., 1.)); float w = snow * smoothstep(.25, .7, n.y + (g - .5) * .5); b = mix(b, vec3(.86, .9, .97), w);
      c = b * (sunC * l + amb * (.55 + .45 * n.y) + ground * .12 * max(-n.y, 0.)) + sunC * f * .10 * max(0., dot(-V, sunD) + .3); o = vec4(fog(c, P), 1.); }`],
  leaf: [`layout(location=0) in vec2 v; layout(location=1) in vec3 p0; layout(location=2) in vec3 d0; layout(location=3) in vec3 p1; layout(location=4) in vec3 rl; layout(location=5) in vec2 ls; uniform mat4 cam; uniform int per; uniform float size, grown; out vec3 P, N; out vec2 U; out vec3 K; ${BEZ}
    void main(){ float id = float(gl_InstanceID % per), s = ls.y * 91.7 + id * 7.13, a = h1(s), b = h1(s + 1.7), e = h1(s + 3.1), g = h1(s + 5.3); vec3 c = p0 + d0 * ls.x * .42, p = bez(p0, c, p1, .15 + .85 * a);
      float on = smoothstep(b - .12, b + .02, leafy.x * 1.03 - .02) * smoothstep(rl.z + .75, rl.z + 1.7 + e * .5, grown); vec3 q = normalize(vec3(b - .5, e - .4, g - .5) + 1e-3), out1 = normalize(p - crown + vec3(0., .3, 0.));
      float fl = T * (2.2 + a * 2.) + s; vec3 y = normalize(q + out1 * .7 + vec3(.25, -.25, .1) * wind * (.6 + .5 * sin(fl)) + .10 * vec3(sin(fl), cos(fl * 1.3), sin(fl * .7)) * (.3 + wind)), x = normalize(cross(y, normalize(vec3(g - .5, .35, a - .5)))), z = cross(x, y);
      float sz = size * (.65 + .7 * g) * on; vec2 w = v; float cup = w.x * w.x * .55 - w.y * w.y * .18; P = p + q * rl.x + (x * w.x * .5 + y * w.y + z * cup) * sz; N = normalize(z * .55 + out1 * .8); U = v; K = vec3(e, a, g); gl_Position = on < .02 ? vec4(2., 2., 2., 1.) : cam * vec4(P, 1.); }`,
    `in vec3 P, N; in vec2 U; in vec3 K; out vec4 o; uniform vec3 la, lb, lc; uniform float petal, tint; ${SHADE}
    void main(){ float y = U.y, w = mix(.9 * sqrt(max(0., y * (1. - y))) * (1.25 - y * .5), .82 * sqrt(max(0., y * (1.02 - y))) * (.62 + y * .75), petal) , e = abs(U.x); if (e > w || (petal > .5 && y > .93 - .5 * (.16 - min(e, .16)) * 0. && e < .08 * (y - .8) * 5.)) discard;
      vec3 b = mix(la, lb, K.x); b = mix(b, lc, smoothstep(.72, 1., K.y)); vec3 V = normalize(eye - P), n = normalize(N); vec3 c;
      if (look > 2.5) { o = vec4(mix(vec3(.05), vec3(.62, .05, .04), step(.5, K.x)), 1.); return; }
      if (look > .5 && look < 1.5) { vec3 h = hue(.02 + tint + K.x * .14); c = h * (1.1 + 1.3 * pow(.5 + .5 * sin(T * 2. + K.y * 40.), 4.)); o = vec4(fog(c, P), 1.); return; }
      float sh = lit(P, .003), d = dot(n, sunD), l = (max(d, 0.) * .75 + .25) * sh, thr = pow(max(dot(-V, sunD), 0.), 3.) * sh;
      if (look > 1.5) { vec3 r = reflect(-V, gl_FrontFacing ? n : -n); vec3 ir = hue(.5 + tint + K.x * .3 + dot(n, V) * .5); c = sky(r) * .5 + ir * .3 * (amb + sunC * .4) + b * .25 * (amb + sunC * l) + sunC * pow(max(dot(r, sunD), 0.), 40.) * 2.; o = vec4(fog(c, P), 1.); return; }
      b *= .86 + .14 * smoothstep(0., .06, e); float inside = smoothstep(.15, 1., length((P - crown) / vec3(leafy.y, leafy.z, leafy.y))); c = b * (sunC * l * .95 + amb * (.45 + .45 * inside + .2 * n.y)) + b * b * sunC * thr * 2.1 + b * sunC * .10; o = vec4(fog(c, P), 1.); }`],
  fall: [`layout(location=0) in vec2 v; uniform mat4 cam; uniform float size, mode, amount; out vec3 P, N; out vec2 U; out vec3 K;
    void main(){ float i = float(gl_InstanceID), a = hi(gl_InstanceID, 0), b = hi(gl_InstanceID, 1), c = hi(gl_InstanceID, 2), d = hi(gl_InstanceID, 3); float on = smoothstep(d - .05, d, amount); vec3 p; float an = a * 6.2832, r = sqrt(b), spin; 
      if (mode < .5) { float life = 9. + 7. * c, t = fract(T / life + d), n = floor(T / life + d); an += n * 2.4; vec3 s = crown + vec3(cos(an) * r * leafy.y * .9, (c - .5) * leafy.z * 1.1, sin(an) * r * leafy.y * .9); float dr = t * life; vec2 q = s.xz + vec2(.8, .35) * wind * dr * .45 + .45 * vec2(sin(dr * 1.7 + a * 9.), cos(dr * 1.3 + b * 9.)); float gy = hill(q) + .03, y = s.y - dr * (.62 + .3 * a); spin = y > gy ? dr * (1.5 + 2. * a) : a * 6.; p = vec3(q.x, max(y, gy), q.y); if (y < gy) on *= 1. - smoothstep(.85, 1., t); on *= smoothstep(0., .05, t); }
      else if (mode < 1.5) { r = pow(b, .62) * (leafy.y * 1.5 + 1.2); vec2 q = vec2(cos(an), sin(an)) * r + vec2(.5, .2) * wind * r * .3; p = vec3(q.x, hill(q) + .025 + .02 * c, q.y); spin = a * 6.; }
      else if (mode < 2.5) { float t = T * (.55 + .3 * a); vec3 box = vec3(22., 13., 22.); p = fract(vec3(a, b, c) + vec3(T * wind * .035 + .02 * sin(t), -t * .085, T * wind * .015)) * box - vec3(11., .6, 11.); spin = t; }
      else { float t = T * .35 + i; p = vec3(cos(an + sin(t) * .5) * r * 6.5, .4 + c * 3.2 + sin(t * 1.7) * .4, sin(an + cos(t * .8) * .5) * r * 6.5); on *= pow(.5 + .5 * sin(T * 1.6 + a * 40.), 3.); spin = 0.; }
      vec3 x, y; if (mode > 1.5) { vec3 f = normalize(eye - p); x = normalize(cross(vec3(0,1,0), f)); y = cross(f, x); } else { float s = spin; x = normalize(vec3(cos(s), .35 * sin(s * 1.3), sin(s))); y = normalize(cross(vec3(.2 * sin(s), 1., .3 * cos(s)), x)); if (mode > .5) { x.y *= .25; y.y *= .25; } }
      float sz = size * (.7 + .6 * c) * on; P = p + (x * v.x * .5 + y * (v.y - .5)) * sz; N = normalize(cross(x, y) + vec3(0., 1., 0.)); U = v; K = vec3(c, a, b); gl_Position = on < .02 ? vec4(2., 2., 2., 1.) : cam * vec4(P, 1.); }`, null],
  dots: [null, `in vec3 P, N; in vec2 U; in vec3 K; out vec4 o; uniform float mode; ${SHADE} void main(){ float d = length(vec2(U.x * .5, U.y - .5)) * 2.; float a = smoothstep(1., mode > 2.5 ? 0. : .35, d); if (a < .02) discard; vec3 c = mode > 2.5 ? vec3(2.6, 2.1, .6) * a * a : (amb * 1.3 + sunC * .5) * vec3(.95, .97, 1.); o = vec4(c * a, mode > 2.5 ? 0. : a * .9); }`],
  land: [`layout(location=0) in vec2 v; uniform mat4 cam; out vec3 P; void main(){ float r = v.x * v.x * 70.; vec2 q = vec2(cos(v.y), sin(v.y)) * r; P = vec3(q.x, hill(q), q.y); gl_Position = cam * vec4(P, 1.); }`,
    `in vec3 P; out vec4 o; uniform vec3 ga, gb; ${SHADE}
    void main(){ if (look > 2.5) { o = vec4(sky(vec3(0., .1, 1.)) * (1. - .10 * exp(-dot(P.xz, P.xz) * .5)), 1.); return; }
      vec2 e = vec2(.05, 0.); vec3 n = normalize(vec3(hill(P.xz - e.xy) - hill(P.xz + e.xy), .1, hill(P.xz - e.yx) - hill(P.xz + e.yx))); float r = length(P.xz);
      if (look > .5 && look < 1.5) { vec2 g = abs(fract(P.xz * .8) - .5) / fwidth(P.xz * .8); float l = 1. - min(min(g.x, g.y), 1.); float ring = pow(.5 + .5 * sin(r * 2.4 - T * 1.8), 24.); vec3 c = hue(.40 - r * .03) * (l * .10 + ring * .16) * exp(-r * .22) + vec3(.2, .1, .5) * .25 * exp(-r * .9); o = vec4(c, 1.); return; }
      float g = fb(P.xz * 1.4); vec3 c = mix(ga, gb, .25 + g) * .85; c = mix(c, vec3(.85, .9, .97), snow * smoothstep(.2, .45, g + snow * .35)); c *= sunC * max(dot(n, sunD), 0.) * lit(P, .0025) + amb * (.75 - .35 * exp(-r * r * 1.4)); o = vec4(fog(c, P), 1.); }`],
  grass: [`layout(location=0) in vec2 v; uniform mat4 cam; uniform float tall; out vec3 P; out vec2 U; out float S; void main(){ float a = hi(gl_InstanceID, 0) * 6.2832, r = .12 + pow(hi(gl_InstanceID, 1), .72) * 15., c = hi(gl_InstanceID, 2); vec2 q = vec2(cos(a), sin(a)) * r; float h = (.10 + .20 * c * c + .12 * n2(q * .7)) * tall * smoothstep(15.2, 9., r); vec2 b = vec2(cos(c * 40.), sin(c * 40.)); float w = (.4 + .6 * n2(q * .35 - vec2(T * .8, T * .3))) * wind + .15; vec3 p = vec3(q.x, hill(q) - .01, q.y); vec2 lean = b * .10 + vec2(.8, .35) * w * .22 * (1. + .3 * sin(T * 3. + c * 30.));
      vec3 side = normalize(cross(vec3(0., 1., 0.), eye - p)); p += side * v.x * .011 * (1. - v.y * .85) * (1. + r * .12); p += vec3(lean.x, 1., lean.y) * vec3(v.y * v.y * h, v.y * h, v.y * v.y * h); P = p; U = v; S = c; gl_Position = h < .01 ? vec4(2., 2., 2., 1.) : cam * vec4(p, 1.); }`,
    `in vec3 P; in vec2 U; in float S; out vec4 o; uniform vec3 ga, gb; ${SHADE} void main(){ vec3 b = mix(ga, gb, U.y * .7 + S * .4); b = mix(b, vec3(.88, .93, 1.), snow * smoothstep(.1, .8, U.y + S * .3)); vec3 V = normalize(P - eye); float s = lit(P, .003); vec3 c = b * (sunC * s * (.35 + .4 * U.y) + amb * (.35 + .55 * U.y)) + b * sunC * s * U.y * pow(max(dot(V, sunD), 0.), 4.) * 1.6; o = vec4(fog(c, P), 1.); }`],
  sky: [`layout(location=0) in vec2 v; uniform mat4 inv; out vec3 W; void main(){ vec4 a = inv * vec4(v, 1., 1.); W = a.xyz / a.w - eye; gl_Position = vec4(v, .99999, 1.); }`,
    `in vec3 W; out vec4 o; void main(){ vec3 d = normalize(W), c = sky(d); if (look > 2.5) { c *= 1. - .035 * fb(gl_FragCoord.xy * .02) - .03 * h2(floor(gl_FragCoord.xy * .7)); o = vec4(c, 1.); return; }
      bool neon = look > .5 && look < 1.5; vec2 sp = d.xz / (abs(d.y) + .35) * 60.; vec2 i = floor(sp); float s = h2(i), tw = .6 + .4 * sin(T * (1. + s * 3.) + s * 50.); float st = step(.985, s) * smoothstep(.45, 0., length(fract(sp) - .5)) * tw; c += st * (neon ? .5 : night * night) * smoothstep(.02, .3, d.y) * vec3(.9, .95, 1.1);
      if (!neon) { float s2 = dot(d, sunD); c += sunC * smoothstep(.99955, .9997, s2) * (night > .5 ? 1.6 : 6.); float cl = fb(d.xz / (max(d.y, 0.) + .22) * 1.3 + vec2(T * .006, 0.)); c = mix(c, mix(hori, sunC * .5 + amb, .45) * 1.15, smoothstep(.5, .85, cl) * .5 * smoothstep(.02, .25, d.y));
        vec2 az = normalize(d.xz + 1e-5); for (int k = 0; k < 3; k++) { float q = float(k), ridge = .115 - q * .038 + (fb(az * (2.2 + q * 1.4) + q * 11. + 20.) - .5) * (.15 - q * .035); vec3 m = mix(mix(hori, zen, .42), ground * (amb + sunC * .16), .28 + q * .24); m = mix(m, hori * .92 + sunC * .03, smoothstep(.0, .17 - q * .02, .125 - q * .038 - d.y) * (.88 - q * .12)); c = mix(c, m, smoothstep(.003, -.003, d.y - ridge) * .95); } }
      o = vec4(c, 1.); }`],
  bright: [`layout(location=0) in vec2 v; out vec2 U; void main(){ U = v * .5 + .5; gl_Position = vec4(v, 0., 1.); }`, `in vec2 U; out vec4 o; uniform sampler2D map; uniform vec2 dir; uniform float cut; void main(){ vec3 s = vec3(0.); float w = 0.; for (int i = -5; i <= 5; i++) { float k = exp(-float(i * i) * .11); vec3 c = texture(map, U + dir * float(i)).rgb; c = min(c, vec3(12.)); if (cut > 0.) c *= smoothstep(cut, cut * 2.2, max(c.r, max(c.g, c.b))); s += c * k; w += k; } o = vec4(s / w, 1.); }`],
  final: [null, `in vec2 U; out vec4 o; uniform sampler2D map, b1, b2, b3; uniform float bloom; void main(){ vec3 c = texture(map, U).rgb; c += (texture(b1, U).rgb * .5 + texture(b2, U).rgb * .7 + texture(b3, U).rgb * .9) * bloom; if (look < 2.5) { c *= 1. - .30 * pow(length((U - .5) * vec2(1., .9)) * 1.25, 3.); c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); } c = pow(clamp(c, 0., 1.), vec3(1. / 2.2)); o = vec4(c + (h2(gl_FragCoord.xy + fract(T)) - .5) / 160., 1.); }`],
  dark: [null, "out vec4 o; void main(){ o = vec4(1.); }"],
  darkleaf: [null, "in vec2 U; uniform float petal; out vec4 o; void main(){ if (abs(U.x) > .85 * sqrt(max(0., U.y * (1. - U.y)))) discard; o = vec4(1.); }"],
};
function program(vs, fs) {
  const p = gl.createProgram(); [[gl.VERTEX_SHADER, SRC[vs][0]], [gl.FRAGMENT_SHADER, SRC[fs][1]]].forEach(([type, src]) => { const s = gl.createShader(type); gl.shaderSource(s, COMMON + src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`${vs}/${fs}: ${gl.getShaderInfoLog(s)}`); gl.attachShader(p, s); });
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${vs}/${fs}: ${gl.getProgramInfoLog(p)}`);
  const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const a = gl.getActiveUniform(p, i), at = gl.getUniformLocation(p, a.name); u[a.name] = (v) => { switch (a.type) { case gl.FLOAT: gl.uniform1f(at, v); break; case gl.FLOAT_VEC2: gl.uniform2fv(at, v); break; case gl.FLOAT_VEC3: gl.uniform3fv(at, v); break; case gl.FLOAT_VEC4: gl.uniform4fv(at, v); break; case gl.FLOAT_MAT4: gl.uniformMatrix4fv(at, false, v); break; default: gl.uniform1i(at, v); } }; }
  return (vals) => { gl.useProgram(p); for (const k in vals) u[k]?.(vals[k]); };
}
const P = { branch: program("branch", "branch"), leaf: program("leaf", "leaf"), fall: program("fall", "leaf"), dots: program("fall", "dots"), land: program("land", "land"), grass: program("grass", "grass"), sky: program("sky", "sky"), blur: program("bright", "bright"), final: program("bright", "final"), darkBranch: program("branch", "dark"), darkLeaf: program("leaf", "darkleaf") };

/* ---------- meshes ---------- */
const buffer = (a, target = gl.ARRAY_BUFFER, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, a, use); return b; };
const bones = buffer(data.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
function grid(nx, ny, at, bone) { const v = [], ix = []; for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) v.push(...at(x / nx, y / ny)); for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const a = y * (nx + 1) + x, b = a + nx + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao); buffer(new Float32Array(v)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); buffer(new Uint16Array(ix), gl.ELEMENT_ARRAY_BUFFER); if (bone) for (let i = 1; i < 6; i++) gl.enableVertexAttribArray(i); gl.bindVertexArray(null); return { vao, n: ix.length }; }
const thick = grid(14, 10, (x, y) => [x * 6.28319, y], true), fine = grid(5, 4, (x, y) => [x * 6.28319, y], true), blade = grid(2, 3, (x, y) => [x * 2 - 1, y], true), flake = grid(2, 3, (x, y) => [x * 2 - 1, y]), land = grid(96, 48, (x, y) => [y, x * 6.28319]), quad = grid(1, 1, (x, y) => [x * 2 - 1, y * 2 - 1]), straw = grid(1, 3, (x, y) => [x * 2 - 1, y]);
function fromBone(start, every) { gl.bindBuffer(gl.ARRAY_BUFFER, bones); [[1, 3, 0], [2, 3, 3], [3, 3, 6], [4, 3, 9], [5, 2, 12]].forEach(([i, n, o]) => { gl.vertexAttribPointer(i, n, gl.FLOAT, false, F * 4, (start * F + o) * 4); gl.vertexAttribDivisor(i, every); }); }
const draw = (m, n) => { gl.bindVertexArray(m.vao); gl.drawElementsInstanced(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0, n); };
function branches() { const f = set.forks, split = Math.min(count, first(Math.min(4, deepest + 1), f)); gl.bindVertexArray(thick.vao); fromBone(0, 1); draw(thick, split); if (count > split) { gl.bindVertexArray(fine.vao); fromBone(split, 1); draw(fine, count - split); } }
function leavesOn() { const f = set.forks, l = Math.max(1, deepest - 2), start = first(l, f), n = count - start; if (n <= 0 || deepest < 1) return null; return { start, n, per: Math.round(clamp(21000 / n, 1, 26)) }; }

/* ---------- where things are drawn ---------- */
let W = 0, H = 0, scale = Math.min(2, devicePixelRatio || 1), msaa, mfbo, mdepth, scene, small = [];
const texture = (w, h) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, HDR ? gl.RGBA16F : gl.RGBA8, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h }; };
const drop = (x) => { if (x) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); } };
function size() {
  const w = Math.max(2, Math.round(innerWidth * scale)), h = Math.max(2, Math.round(innerHeight * scale)); if (w === W && h === H) return; W = canvas.width = w; H = canvas.height = h;
  gl.deleteFramebuffer(mfbo ?? null); gl.deleteRenderbuffer(msaa ?? null); gl.deleteRenderbuffer(mdepth ?? null); drop(scene); small.flat().forEach(drop);
  const n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)); mfbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, mfbo); msaa = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, msaa); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, HDR ? gl.RGBA16F : gl.RGBA8, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, msaa); mdepth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, mdepth); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, mdepth);
  scene = texture(W, H); small = [4, 10, 26].map((k) => [0, 1].map(() => texture(Math.max(2, W / k | 0), Math.max(2, H / k | 0))));
}
const SHADOW = 2048, stex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, stex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
const sfbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, sfbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, stex, 0); gl.drawBuffers([gl.NONE]);

/* ---------- a little matrix math ---------- */
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const lookAt = (e, c) => { const z = norm(e.map((v, i) => v - c[i])), x = norm(cross([0, 1, 0], z)), y = cross(z, x); return { m: new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]), x, y, z }; };
function invert(m) { const a = Array.from({ length: 4 }, (_, r) => [m[r], m[4 + r], m[8 + r], m[12 + r], +(r === 0), +(r === 1), +(r === 2), +(r === 3)]); for (let c = 0; c < 4; c++) { let p = c; for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r; [a[c], a[p]] = [a[p], a[c]]; const d = a[c][c] || 1e-9; for (let k = 0; k < 8; k++) a[c][k] /= d; for (let r = 0; r < 4; r++) if (r !== c) { const f = a[r][c]; for (let k = 0; k < 8; k++) a[r][k] -= f * a[c][k]; } } const o = new Float32Array(16); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r][4 + c]; return o; }

/* ---------- light and season ---------- */
const SKY = [[-1, "#1a2656", "#0a1130", "#8aa6ee", 0.62], [-0.16, "#3a3468", "#121a42", "#98a0ee", 0.55], [-0.02, "#e08a72", "#2f3a78", "#ff9a6a", 0.9], [0.14, "#ffc493", "#5479b8", "#ffb673", 2.3], [0.45, "#cfe0ee", "#4b86c9", "#ffe6c2", 3.1], [1, "#c9e2f4", "#3a7ccb", "#fff4e2", 3.4]].map(([h, a, b, c, k]) => ({ h, a: lin(a), b: lin(b), c: lin(c).map((v) => v * k) }));
const YEAR = [
  { la: "#ff9fc0", lb: "#ffd9e5", lc: "#fff4f7", ga: "#3f6636", gb: "#8fae62", on: 1, petal: 1, litter: 0.7, fall: 0.55, snow: 0, tall: 1, size: 1.12 },
  { la: "#2f6f2c", lb: "#79ab3a", lc: "#b9d765", ga: "#2a5530", gb: "#6f9a4a", on: 1, petal: 0, litter: 0.03, fall: 0.04, snow: 0, tall: 1.25, size: 1.12 },
  { la: "#c8351a", lb: "#f0862a", lc: "#f8cc4a", ga: "#6f5a34", gb: "#b9985a", on: 0.86, petal: 0, litter: 1, fall: 0.8, snow: 0, tall: 0.95, size: 1.15 },
  { la: "#a65a3a", lb: "#c98a5a", lc: "#e0b080", ga: "#6d6a5c", gb: "#a7a596", on: 0.0, petal: 0, litter: 0, fall: 0, snow: 1, tall: 0.55, size: 1 },
].map((s) => { for (const k of ["la", "lb", "lc", "ga", "gb"]) s[k] = lin(s[k]); return s; });
function year(v) { const x = (((v / 25 - 0.5) % 4) + 4) % 4, i = Math.floor(x), k = smooth(0.18, 0.82, x - i), a = YEAR[i], b = YEAR[(i + 1) % 4], o = {}; for (const p in a) o[p] = Array.isArray(a[p]) ? mix3(a[p], b[p], k) : mix(a[p], b[p], k); return o; }
function turn(c, deg) { if (!deg) return c; const a = (deg * Math.PI) / 180, s = Math.sin(a), q = Math.cos(a), k = (1 - q) / 3, r = Math.sqrt(1 / 3) * s; return [c[0] * (q + k) + c[1] * (k - r) + c[2] * (k + r), c[0] * (k + r) + c[1] * (q + k) + c[2] * (k - r), c[0] * (k - r) + c[1] * (k + r) + c[2] * (q + k)].map((v) => Math.max(0.004, v)); }
function daylight(h) { const a = ((h - 6) / 12) * Math.PI, up = Math.sin(a), day = up > -0.1; let i = 0; while (i < SKY.length - 2 && SKY[i + 1].h < up) i++; const A = SKY[i], B = SKY[i + 1], k = smooth(A.h, B.h, up), hori = mix3(A.a, B.a, k), zen = mix3(A.b, B.b, k), sun = mix3(A.c, B.c, k), dir = day ? norm([Math.cos(a) * 0.9 + 0.25, Math.max(up, 0.03), -0.62]) : norm([0.5, 0.62, -0.6]); return { hori, zen, sun, dir, night: smooth(0.02, -0.22, up) }; }

/* ---------- pointer ---------- */
let yaw = 0.35, pitch = 0.06, vyaw = 0, zoom = 1, zoomTo = 1, act = null, touched = 0, cam = null; const fingers = new Map(); let pinch = 0;
const reach = (x, y) => { if (!cam) return false; const m = cam.VP, w = innerWidth, h = innerHeight; for (let i = 0; i < count; i += count > 1500 ? 3 : 1) { const o = i * F, X = data[o + 6], Y = data[o + 7], Z = data[o + 8], q = m[3] * X + m[7] * Y + m[11] * Z + m[15], sx = ((m[0] * X + m[4] * Y + m[8] * Z + m[12]) / q * 0.5 + 0.5) * w, sy = (0.5 - (m[1] * X + m[5] * Y + m[9] * Z + m[13]) / q * 0.5) * h; if (Math.abs(sx - x) < 24 && Math.abs(sy - y) < 24) return true; } return false; };
canvas.addEventListener("pointerdown", (e) => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); touched = performance.now(); if (fingers.size === 2) { act = null; tug.on = false; const [a, b] = [...fingers.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]) * zoomTo; return; } act = { kind: reach(e.clientX, e.clientY) ? "pull" : "walk", x: e.clientX, y: e.clientY, X: e.clientX, Y: e.clientY }; canvas.classList.add("held"); hint.classList.add("gone"); });
canvas.addEventListener("pointermove", (e) => {
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size === 2) { const [a, b] = [...fingers.values()]; zoomTo = clamp(pinch / Math.hypot(a[0] - b[0], a[1] - b[1]), 0.35, 1.8); return; }
  if (!act) { canvas.classList.toggle("reach", e.pointerType === "mouse" && reach(e.clientX, e.clientY)); return; } touched = performance.now();
  if (act.kind === "walk") { const dx = e.clientX - act.x, dy = e.clientY - act.y; yaw -= dx * 0.006; vyaw = -dx * 0.25; pitch = clamp(pitch + dy * 0.004, -0.03, 1.1); act.x = e.clientX; act.y = e.clientY; }
  else { let dx = (e.clientX - act.X) / innerHeight * 9, dy = -(e.clientY - act.Y) / innerHeight * 9; const l = Math.hypot(dx, dy), k = l > 0 ? Math.min(l, 3 * Math.tanh(l / 3)) / l : 0; dx *= k; dy *= k; tug.on = true; tug.tx = cam.x[0] * dx + cam.y[0] * dy; tug.ty = cam.x[1] * dx + cam.y[1] * dy; tug.tz = cam.x[2] * dx + cam.y[2] * dy; }
});
const release = (e) => { fingers.delete(e.pointerId); if (act?.kind === "pull" && tug.on) gust = Math.min(1.4, gust + Math.hypot(tug.x, tug.y, tug.z) * 0.4); tug.on = false; act = null; canvas.classList.remove("held"); };
canvas.addEventListener("pointerup", release); canvas.addEventListener("pointercancel", release);
canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoomTo = clamp(zoomTo * Math.exp(clamp(e.deltaY, -60, 60) * 0.0016), 0.35, 1.8); }, { passive: false });

/* ---------- the desk ---------- */
for (const name in KINDS) { const b = document.createElement("button"); b.type = "button"; b.textContent = name; b.onclick = () => { stopYear(); change(KINDS[name], true); now.angle = name === "The first one" ? 0 : now.angle; }; $("#kinds").append(b); }
form.addEventListener("submit", (e) => e.preventDefault());
form.addEventListener("input", (e) => { const { name, value } = e.target; if (name === "season") stopYear(); change({ [name]: +value }); });
const pick = (a) => a[Math.floor(Math.random() * a.length)], any = (a, b) => Math.round(mix(a, b, Math.random()));
$("#surprise").onclick = () => { stopYear(); const forks = pick([2, 2, 2, 3, 3, 4, 5]), flat = Math.random() < 0.18; change({ forks, levels: DEEPEST[forks], angle: any(14, forks > 3 ? 62 : 50), length: any(forks > 2 ? 62 : 72, forks > 2 ? 80 : 85), round: flat ? 0 : 100, twist: any(20, 170), droop: any(-60, 80), wild: flat ? pick([0, 0, 30]) : any(10, 85), leaves: any(30, 100), size: any(24, 78), tint: pick([0, 0, 0, any(-180, 180)]), trunk: any(22, 82), season: any(0, 100), time: pick([6.6, 7.4, 9, 12, 16.4, 17.4, 18, 21, 23]), wind: any(10, 65), look: pick([0, 0, 0, 0, 1, 2, 2]) }, true); };
$("#grow").onclick = () => { change({}, true); now.angle = 0; };
let passing = false; const stopYear = () => { passing = false; $("#year").setAttribute("aria-pressed", "false"); };
$("#year").onclick = () => { passing = !passing; $("#year").setAttribute("aria-pressed", passing); };
$("#save").onclick = () => { frame(performance.now(), true); canvas.toBlob((b) => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "fractal-tree.png"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }, "image/png"); };
$("#share").onclick = async (e) => { const b = e.currentTarget; history.replaceState(null, "", link()); try { await navigator.clipboard.writeText(location.href); b.textContent = "Link copied"; } catch { b.textContent = "Copy it from the address bar"; } setTimeout(() => { b.textContent = "Copy link"; }, 2200); };
$("#toggle").onclick = (e) => { const away = desk.classList.toggle("away"); e.currentTarget.textContent = away ? "Show levers" : "Hide levers"; e.currentTarget.setAttribute("aria-expanded", !away); };
setTimeout(() => hint.classList.add("gone"), 9000);

/* ---------- every frame ---------- */
let last = performance.now(), shift = 0, slow = 0, told = 0;
function frame(ms, again) {
  const dt = again ? 0 : Math.min(0.04, Math.max(0, (ms - last) / 1000)), t = ms / 1000; if (!again) last = ms; size();
  if (dt && document.visibilityState === "visible") { slow = mix(slow, dt, 0.04); if (slow > 0.024 && scale > 1 && t > 5) { scale = Math.max(1, scale * 0.8); slow = 0.012; } }
  if (passing) { set.season = (set.season + dt * 3.6) % 100; if (ms - told > 120) { told = ms; read(); } }
  // The damped bounce, on everything
  for (const k of BOUNCY) { if (calm) { now[k] = set[k]; continue; } speed[k] += ((set[k] - now[k]) * 62 - speed[k] * 5.2) * dt; now[k] += speed[k] * dt; }
  now.length = clamp(now.length, 40, 93); now.trunk = Math.max(3, now.trunk); now.size = Math.max(6, now.size);
  for (const k of SLOW) { let d = set[k] - now[k]; if (k === "season") d = ((d + 150) % 100) - 50; if (k === "time") d = ((d + 36) % 24) - 12; now[k] += d * (1 - Math.exp(-dt * (calm ? 60 : 3.2))); } now.time = (now.time + 24) % 24;
  const goal = Math.min(set.levels, DEEPEST[set.forks]); grown = calm ? goal : grown < goal ? Math.min(goal, grown + dt * (0.9 + grown * 0.32)) : Math.max(goal, grown - dt * 7);
  for (const a of ["x", "y", "z"]) { const to = tug.on ? tug[`t${a}`] : 0; tug[`v${a}`] += ((to - tug[a]) * (tug.on ? 130 : 46) - tug[`v${a}`] * (tug.on ? 16 : calm ? 14 : 2.3)) * dt; tug[a] += tug[`v${a}`] * dt; } gust *= Math.exp(-dt * 0.9);
  const [top, side] = skeleton(calm ? 0 : t), ek = 1 - Math.exp(-dt * 2.6); high += (Math.max(2.6, top) - high) * ek; wide += (Math.max(1.2, side) - wide) * ek;
  gl.bindBuffer(gl.ARRAY_BUFFER, bones); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * F);

  // Walk slowly around it until someone takes over
  if (!act) { yaw += vyaw * dt; vyaw *= Math.exp(-dt * 2.6); if (!calm && now.round > 50 && ms - touched > 6000) yaw += dt * 0.045; if (now.round < 40 && ms - touched > 2500) yaw += (Math.round(yaw / 6.2832) * 6.2832 - yaw) * (1 - Math.exp(-dt * 2)); }
  zoom += (zoomTo - zoom) * (1 - Math.exp(-dt * 9)); const away = desk.classList.contains("away") || desk.hidden, gone = away ? 0 : desk.offsetHeight / innerHeight; shift += (gone - shift) * (again || !cam ? 1 : 1 - Math.exp(-dt * 7));
  const free = 1 - shift, aspect = innerWidth / (innerHeight * free), tan = Math.tan(0.31), dist = Math.max((high * 0.545) / tan, (wide * 1.06) / (tan * aspect)) * zoom + wide * 0.35, mid = [0, high * mix(0.47, 0.55, clamp(1.4 - zoom)), 0], cp = Math.cos(pitch), eye = [Math.sin(yaw) * cp * dist, Math.max(0.35, mid[1] + Math.sin(pitch) * dist - high * 0.12), Math.cos(yaw) * cp * dist];
  const v = lookAt(eye, mid), n = 0.08, f = 160, pr = new Float32Array([1 / (tan * aspect), 0, 0, 0, 0, free / tan, 0, 0, 0, -shift, -(f + n) / (f - n), -1, 0, 0, (-2 * f * n) / (f - n), 0]), VP = mul(pr, v.m); cam = { VP, x: v.x, y: v.y };

  const Y = year(now.season), sun = daylight(now.time), look = set.look, neon = look === 1, ink = look === 3, crown = [0, high * 0.62, 0], ld = [...sun.dir]; ld[1] = Math.max(ld[1], 0.2); const Ld = norm(ld), rad = Math.max(wide, high * 0.55) * 1.12 + 0.4, lc = [0, high * 0.48, 0], lv = lookAt(lc.map((c, i) => c + Ld[i] * 40), lc), LP = mul(new Float32Array([1 / rad, 0, 0, 0, 0, 1 / rad, 0, 0, 0, 0, -2 / 79, 0, 0, 0, -81 / 79, 1]), lv.m);
  const amb = mix3(sun.zen, sun.hori, 0.45).map((c) => c * 1.05 + 0.012), leaves = leavesOn(), amount = (now.leaves / 100) * (look === 0 ? Y.on : Math.max(Y.on, look === 2 ? 0.7 : 0.6)), leafSize = 0.0032 * now.size * Y.size * (neon ? 0.55 : 1) * mix(0.75, 1.15, clamp(high / 8)) * Math.max(1, Math.sqrt((leaves ? 9000 / (leaves.n * leaves.per) : 1)) ** 0.7);
  const all = { VP, LP, eye, sunD: sun.dir, sunC: sun.sun, amb, hori: sun.hori, zen: sun.zen, ground: Y.ga, crown, T: calm ? 0 : t % 3600, look, night: sun.night, snow: Y.snow, wind: now.wind / 100 + gust * 0.6, leafy: [amount, wide, high * 0.5, 0], shade: 0, map: 0, tint: now.tint / 360, levels: deepest, bark: lin("#5a4638"), la: turn(Y.la, now.tint), lb: turn(Y.lb, now.tint), lc: turn(Y.lc, now.tint), petal: Y.petal, ga: Y.ga, gb: Y.gb, size: leafSize, grown, per: leaves?.per ?? 1, tall: Y.tall };

  gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.activeTexture(gl.TEXTURE0);
  const leafPass = (p, m) => { if (!leaves || amount < 0.01) return; P[p]({ ...all, cam: m }); gl.bindVertexArray(blade.vao); fromBone(leaves.start, leaves.per); draw(blade, leaves.n * leaves.per); };
  if (!neon && !ink) { gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, sfbo); gl.viewport(0, 0, SHADOW, SHADOW); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); P.darkBranch({ ...all, cam: LP, px: 0 }); branches(); leafPass("darkLeaf", LP); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, mfbo); gl.viewport(0, 0, W, H); gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.bindTexture(gl.TEXTURE_2D, stex);
  const sees = { ...all, cam: VP }; P.branch({ ...sees, px: (tan * 0.62) / (H * free) * 1.6 * (ink ? 1.6 : 1) }); branches(); leafPass("leaf", VP);
  if (!ink) { if (!neon) { P.grass(sees); draw(straw, 34000); } P.land(sees); draw(land, 1);
    if (!neon && look === 0) { const shed = Y.fall * (now.leaves / 100) * smooth(4, 7, grown); if (shed > 0.01) { P.fall({ ...sees, mode: 0, amount: clamp(shed * (0.35 + all.wind * 0.9)), size: leafSize * 1.05 }); draw(flake, 900); } if (Y.litter * now.leaves > 1) { P.fall({ ...sees, mode: 1, amount: Y.litter * (now.leaves / 100) * smooth(5, 9, grown + (set.forks > 2 ? 3 : 0)), size: leafSize * 1.1 }); draw(flake, 5200); } } }
  P.sky({ ...sees, inv: invert(VP) }); gl.depthFunc(gl.LEQUAL); draw(quad, 1); gl.depthFunc(gl.LESS);
  if (!ink && !neon) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); if (Y.snow > 0.05) { P.dots({ ...sees, mode: 2, amount: Y.snow, size: 0.055 }); draw(flake, 1500); } if (sun.night > 0.2 && Y.snow < 0.5) { P.dots({ ...sees, mode: 3, amount: sun.night * (1 - Y.snow), size: 0.13 }); draw(flake, 90); } gl.depthMask(true); gl.disable(gl.BLEND); }

  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, mfbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, scene.f); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.disable(gl.DEPTH_TEST);
  let from = scene; if (!ink) small.forEach(([a, b], i) => { for (const [to, dir] of [[a, [1 / a.w, 0]], [b, [0, 1 / b.h]]]) { gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.w, to.h); gl.bindTexture(gl.TEXTURE_2D, from.t); P.blur({ map: 0, dir, cut: from === scene ? (neon ? 0.35 : 1.25) : 0 }); draw(quad, 1); from = to; } });
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); [scene, ...small.map((s) => s[1])].forEach((x, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x.t); }); P.final({ ...all, map: 0, b1: 1, b2: 2, b3: 3, bloom: ink ? 0 : neon ? 1.15 : 0.32 }); draw(quad, 1);
  for (let i = 3; i >= 0; i--) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
}
canvas.addEventListener("webglcontextlost", () => { setTimeout(() => location.reload(), 600); });
read(); const loop = (ms) => { requestAnimationFrame(loop); frame(ms); }; requestAnimationFrame(loop);
})();
