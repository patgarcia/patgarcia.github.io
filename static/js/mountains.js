/*
  The end of the page: the stone and its three companions break into Voronoi
  cells and land as a mountain range. The view is the drawing that used to close
  the first version of this site (img/mountains.png), mirrored so that its open
  sky sits behind the words.
*/
window.createMountains = (gl, tools) => {
  "use strict";
  const { mix, clamp, add, sub, mul, dot, cross, unit, oklch, isDark, calm, FOCAL, DIST } = tools;
  const NEAR = 2.5, FAR = 46, WIDE = 1.1, STRIDE = 17;
  const FORM = 0.75, TOTAL = 3.5; // seconds: the stones gather, then become the land

  /* ---------- the land ---------- */
  // Same land on every visit.
  let state = 20;
  const random = () => { state = (state + 0x6d2b79f5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const grain = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
    return mix(mix(grain(i, j), grain(i + 1, j), u), mix(grain(i, j + 1), grain(i + 1, j + 1), u), v) * 2 - 1;
  };
  // across (as an angle from the eye), distance, height, reach, and the stone it is made of
  const PEAKS = [
    [0.25, 17, 5.0, 4.6, 0], [0.145, 16.5, 2.5, 3.2, 0], [0.4, 18, 2.1, 3.8, 0],
    [-0.025, 20, 3.9, 4.3, 1], [-0.115, 18, 2.0, 3.0, 1], [0.065, 18, 1.7, 3.0, 1],
    [-0.42, 25, 2.5, 5.4, 2], [-0.6, 24, 2.0, 5, 2], [0.66, 22, 3.0, 6, 2],
    [0.13, 10.6, 1.0, 2.3, 3], [0.035, 11, 0.85, 1.4, 3], [0.35, 11.6, 1.1, 2, 3], [0.29, 7.4, 0.5, 1.4, 3], [0.62, 9, 0.8, 2.4, 3],
  ].map(([a, w, h, r, from]) => ({ x: a * w, w, h, r, from }));
  function height(x, w) {
    let y = noise(x * 0.35, w * 0.35) * 0.14 + noise(x * 0.9 + 9, w * 0.9) * 0.05, from = -1, top = 0;
    PEAKS.forEach((p, i) => {
      const dx = x - p.x, dw = w - p.w, turn = Math.atan2(dw, dx);
      const reach = p.r * (1 + 0.2 * Math.sin(turn * 3 + i * 1.7) + 0.13 * Math.sin(turn * 5 + i * 4.1));
      const k = 1 - Math.hypot(dx, dw) / reach;
      if (k <= 0) return;
      const rough = 1 + noise(x * 1.5 / Math.sqrt(p.r / 4) + i * 7, w * 1.5 / Math.sqrt(p.r / 4)) * 0.34 * Math.min(1, (1 - k) * 2.2);
      const h = p.h * Math.pow(k, 1.32) * rough;
      if (h > top) { top = h; from = p.from; }
    });
    return { y: y + top - 1, top, from };
  }

  // Seeds are scattered as the eye sees them, so far cells are not smaller than
  // near ones: u is the angle across, v the logarithm of the distance.
  function* scatter() {
    const seeds = [], grid = new Map(), G = 0.03, lo = Math.log(NEAR), hi = Math.log(FAR);
    const near = (u, v, reach, each) => {
      const n = Math.ceil(reach / G), i = Math.floor(u / G), j = Math.floor(v / G);
      for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) (grid.get((i + a) * 1000 + j + b) || []).forEach(each);
    };
    for (let n = 0; n < 150000; n++) {
      if (n % 300 === 0) yield;
      const u = (random() * 2 - 1) * WIDE, v = mix(lo, hi, random()), w = Math.exp(v);
      // coarser towards the sides, which only very wide screens show
      const side = 1 + clamp((Math.abs(u) - 0.6) / 0.3);
      let free = true;
      near(u, v, 0.012, (s) => { if (free && Math.hypot(s.u - u, s.v - v) < (0.012 * side + s.r) / 2) free = false; });
      if (!free) continue;
      const land = height(u * w, w), r = (land.top > 0.12 ? 0.012 : 0.025) * side;
      near(u, v, r, (s) => { if (free && Math.hypot(s.u - u, s.v - v) < (r + s.r) / 2) free = false; });
      if (!free) continue;
      const s = { u, v, r, from: land.from }, key = Math.floor(u / G) * 1000 + Math.floor(v / G);
      seeds.push(s); grid.has(key) ? grid.get(key).push(s) : grid.set(key, [s]);
    }
    // A cell is what remains of a square once every neighbor has taken its half.
    for (let n = 0; n < seeds.length; n++) {
      if (n % 40 === 0) yield;
      const s = seeds[n], R = 0.028 * (s.r > 0.025 ? 2 : s.r > 0.012 ? 1.5 : 1); let cell = [[-R, -R], [R, -R], [R, R], [-R, R]];
      const others = []; near(s.u, s.v, R * 2, (o) => { if (o !== s) others.push([o.u - s.u, o.v - s.v]); });
      others.sort((a, b) => Math.hypot(...a) - Math.hypot(...b)).forEach(([a, b]) => {
        const half = (a * a + b * b) / 2, side = (p) => p[0] * a + p[1] * b - half, out = [];
        if (!cell.some((p) => side(p) > 0)) return;
        cell.forEach((p, i) => {
          const q = cell[(i + 1) % cell.length], d = side(p), e = side(q);
          if (d <= 0) out.push(p);
          if (d * e < 0) { const t = d / (d - e); out.push([mix(p[0], q[0], t), mix(p[1], q[1], t)]); }
        });
        cell = out;
      });
      s.cell = cell.map(([a, b]) => { const w = Math.exp(s.v + b); return [(s.u + a) * w, w]; });
    }
    return seeds.filter((s) => s.cell.length > 2).sort((a, b) => b.v - a.v);
  }

  const verts = [];
  // shape: a list of triangles, each [a, b, c] with the first corner inside the cell
  function piece(shape, centre, look, soft, rimmed) {
    const seed = random(), normals = shape.map(([a, b, c]) => cross(sub(b, a), sub(c, a)));
    const whole = unit(normals.reduce(add));
    shape.forEach((tri, i) => {
      const n = unit(add(mul(whole, soft), mul(unit(normals[i]), 1 - soft)));
      tri.forEach((p, k) => verts.push(...sub(p, centre), ...centre, ...n, look.high, look.shade(p), look.kind, rimmed && k ? 1 : 0, seed, look.from, look.hue, 0));
    });
  }
  // Is a point in the shadow of something, for a low sun on the left?
  const SUN = unit([-0.62, 0.5, 0.42]);
  function shade(p) {
    let dark = 0;
    for (let t = 0.25; t < 6; t *= 1.35) { const over = height(p[0] + SUN[0] * t, -(p[2] + SUN[2] * t)).y - (p[1] + SUN[1] * t); dark = Math.max(dark, over / (0.12 + t * 0.12)); }
    return 1 - clamp(dark);
  }
  // Built a little at a time, so scrolling never waits for it.
  function* build() {
    const seeds = yield* scatter(), at = (x, w) => [x, height(x, w).y, -w];
    // the corner closest to each summit becomes the summit
    const tips = PEAKS.map((p) => {
      let best = null, d = 9;
      seeds.forEach((s) => s.cell.forEach((c) => { const e = Math.hypot(c[0] - p.x, c[1] - p.w); if (e < d) { d = e; best = c; } }));
      return { from: best, to: [p.x, height(p.x, p.w).y, -p.w] };
    });
    // every corner is shared by three cells, so work each one out once
    const known = new Map(), lit = new Map();
    const corner = (c) => {
      const key = Math.round(c[0] * 1e4) + "," + Math.round(c[1] * 1e4);
      let p = known.get(key);
      if (!p) { const t = tips.find((o) => Math.hypot(o.from[0] - c[0], o.from[1] - c[1]) < 1e-5); p = t ? t.to : at(...c); known.set(key, p); }
      return p;
    };
    const shadow = (p) => { let v = lit.get(p); if (v === undefined) lit.set(p, v = shade(p)); return v; };
    yield;
    for (let n = 0; n < seeds.length; n++) {
      if (n % 20 === 0) yield;
      const s = seeds[n], ring = s.cell.map(corner), m = mul(ring.reduce(add), 1 / ring.length);
      const from = s.from >= 0 ? s.from : Math.floor(random() * 4);
      piece(ring.map((p, i) => [m, p, ring[(i + 1) % ring.length]]), m, { high: s.from < 0 ? 0 : clamp((m[1] + 0.8) / 3.2), shade: shadow, kind: s.from < 0 ? 0 : 1, from, hue: random() }, 0.72, true);
    }
    // boulders
    const G = (1 + Math.sqrt(5)) / 2, ico = [[-1, G, 0], [1, G, 0], [-1, -G, 0], [1, -G, 0], [0, -1, G], [0, 1, G], [0, -1, -G], [0, 1, -G], [G, 0, -1], [G, 0, 1], [-G, 0, -1], [-G, 0, 1]].map(unit);
    const sides = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const things = [];
    [[0.27, 5.9, 0.12], [0.075, 6.9, 0.27], [-0.05, 7.1, 0.14], [-0.1, 6.1, 0.18], [-0.25, 9, 0.16], [-0.35, 10, 0.17], [-0.385, 12.4, 0.2], [0.31, 9.6, 0.24], [0.42, 8.4, 0.2], [0.55, 7, 0.25]].forEach(([a, w, r]) => {
      const p = ico.map((v) => mul([v[0] * 1.25, v[1] * 0.85, v[2]], r * (0.8 + random() * 0.45))), c = add(at(a * w, w), [0, r * 0.3, 0]);
      things.push([w, () => piece(sides.map((t) => t.map((i) => add(p[i], c))), c, { high: 0.3, shade: (q) => clamp(0.55 + (q[1] - c[1]) / r), kind: 2, from: 3, hue: random() }, 0, false)]);
    });
    // trees: a trunkless spindle, five sides, widest near the ground
    [[-0.405, 8.3, 1.0], [-0.375, 7.5, 0.66], [-0.315, 9.8, 0.72], [-0.29, 9, 0.44], [-0.3, 9.5, 0.5], [-0.335, 12, 0.6], [-0.365, 11.6, 0.55], [-0.46, 12.4, 0.62], [-0.235, 11, 0.42], [-0.25, 12.6, 0.44], [-0.205, 11.8, 0.38], [-0.53, 9.5, 0.9], [-0.6, 10.5, 0.8], [0.5, 12, 0.6]].forEach(([a, w, h]) => {
      const c = at(a * w, w), turn = random() * 6, tip = add(c, [0, h, 0]), foot = add(c, [0, -0.03, 0]), ring = [0, 1, 2, 3, 4].map((k) => { const t = turn + (k * Math.PI * 2) / 5; return add(c, [Math.cos(t) * h * 0.15, h * (0.1 + random() * 0.06), Math.sin(t) * h * 0.15]); });
      const shape = ring.flatMap((p, k) => { const q = ring[(k + 1) % 5]; return [[tip, q, p], [foot, p, q]]; });
      things.push([w, () => piece(shape, add(c, [0, h * 0.4, 0]), { high: 0.2, shade: () => 0.9, kind: 3, from: 2, hue: random() }, 0, false)]);
    });
    things.sort((a, b) => b[0] - a[0]).forEach(([, make]) => make());
    return new Float32Array(verts.splice(0));
  }

  /* ---------- drawing ---------- */
  const VERT = `#version 300 es
  layout(location=0) in vec3 aOff; layout(location=1) in vec3 aHome; layout(location=2) in vec3 aN;
  layout(location=3) in vec3 aLook; layout(location=4) in float aEdge; layout(location=5) in vec4 aSeed;
  uniform vec4 uFrom[4]; uniform vec4 uView; // focal x, focal y, shift x, shift y
  uniform vec4 uTouch; uniform float uT, uDist;
  out vec3 vN, vLook, vPos; out float vEdge, vLand, vW; flat out vec4 vSeed;
  float h(float n) { return fract(sin(n * 127.1 + aSeed.x * 311.7) * 43758.5453); }
  vec3 spin(vec3 v, vec3 k, float a) { return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1. - cos(a)); }
  void main() {
    // far ground first, then the peaks from the foot up
    float wait = aLook.x * .3 + h(1.) * .22 + (aLook.z < 1.5 ? 0. : .14);
    float b = clamp((uT - wait) / .48, 0., 1.);
    float rise = b * b * (3. - 2. * b);
    vec4 from = uFrom[int(aSeed.y + .5)];
    // a place on the stone, undoing the shift of the lens
    float t = 6.2832 * h(2.), c = h(3.) * 2. - 1.;
    vec3 shell = vec3(cos(t) * sqrt(1. - c * c), c, sin(t) * sqrt(1. - c * c));
    vec3 a = from.xyz + shell * from.w * .72;
    a.z -= uDist;
    a.xy += uView.zw * a.z / uView.xy;
    vec3 p = mix(a, aHome, rise);
    float air = sin(rise * 3.1416);
    p += air * clamp(-aHome.z / 13., .3, 1.) * vec3((h(4.) - .5) * 3., .5 + 1.6 * h(5.), (h(6.) - .5) * 3.);
    float loose = 1. - rise;
    vec3 axis = normalize(vec3(h(7.) - .5, h(8.) - .5, h(9.) - .5) + .01);
    float grow = mix(from.w * .3 / max(.2, length(aOff) + .2), 1., rise);
    float roll = loose * (3. + 6. * h(10.));
    // cells rise a little under the pointer
    vec2 seen = aHome.xy * uView.xy / -aHome.z + uView.zw;
    float d = length((seen - uTouch.xy) * vec2(uView.y / uView.x, 1.));
    float up = exp(-d * d * 42.) * uTouch.z * rise;
    // trees and boulders ride up on the ground beneath them, leaning a little
    bool thing = aLook.z > 1.5;
    p.y += up * (thing ? .9 : .35 + .65 * h(11.)) * .034 * -aHome.z;
    vec3 v = p + spin(aOff * grow * (thing ? 1. : 1. - up * .12), axis, roll + up * (h(12.) - .5) * .35);
    vN = spin(aN, axis, roll + up * (h(12.) - .5) * (thing ? .35 : .8));
    vLook = aLook; vEdge = aEdge; vLand = rise; vSeed = aSeed; vPos = v; vW = -v.z;
    float w = max(-v.z, .05);
    float shown = step(.0001, b);
    gl_Position = shown * vec4(v.x * uView.x + uView.z * w, v.y * uView.y + uView.w * w, (w / 27. - 1.) * w, w) + (1. - shown) * vec4(0., 0., 2., 1.);
  }`;
  const FRAG = `#version 300 es
  precision highp float;
  in vec3 vN, vLook, vPos; in float vEdge, vLand, vW; flat in vec4 vSeed;
  uniform vec3 uSnow, uRock, uGround, uShade, uGem[8]; uniform vec2 uLight; uniform float uDark;
  out vec4 outColor;
  void main() {
    vec3 N = normalize(vN), view = normalize(-vPos);
    if (vLand < .999 && dot(N, view) < 0.) N = -N;
    vec3 L = normalize(vec3(uLight.x * 1.1 - .45, .5 + uLight.y * .35, .5));
    float sun = max(dot(N, L), 0.) * mix(1., vLook.y, .75), sky = .5 + .5 * N.y;
    float snow = smoothstep(.25, .85, vLook.x + (vSeed.z - .5) * .35);
    vec3 base = vLook.z < .5 ? uGround : vLook.z < 1.5 ? mix(uRock, uSnow, snow) : uShade;
    vec3 gem = uGem[int(vSeed.z * 7.99)];
    // each cell keeps a little of the stone it came from
    float keep = vLook.z < .5 ? .05 : vLook.z < 1.5 ? mix(.13, .24, uDark) * (1. - .6 * snow) : .2;
    base = mix(gem, mix(base, gem, keep), smoothstep(.55, 1., vLand));
    vec3 col = base * (.24 + .2 * sky + .8 * sun);
    if (vLook.z < .5) col = base * mix(.72, 1., mix(vLook.y, 1., .25)) * (.8 + .22 * sun + (vSeed.z - .5) * .07);
    float glint = pow(max(dot(N, normalize(L + view)), 0.), 40.);
    col += glint * (.12 + .5 * (1. - vLand));
    col = col / (1. + max(0., max(col.r, max(col.g, col.b)) - .88) * .8); // no burnt-out snow
    float px = fwidth(vEdge);
    float seam = smoothstep(1. - px * 1.6, 1. - px * .4, vEdge);
    col = mix(col, mix(col, vec3(1.), .5), seam * (vLook.z < .5 ? .14 : .34) * smoothstep(.9, .3, px));
    // far away, the land melts into the room
    float a = 1. - smoothstep(24., 44., vW);
    outColor = vec4(clamp(col, 0., 1.) * a, a);
  }`;
  let prog, U, vao, count = 0, land = null;
  const api = { t: 0, on: false, get pieces() { return count / 3; } };
  api.setup = () => {
    const make = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    prog = gl.createProgram();
    gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    U = Object.fromEntries(["uFrom", "uView", "uTouch", "uT", "uDist", "uSnow", "uRock", "uGround", "uShade", "uGem", "uLight", "uDark"].map((k) => [k, gl.getUniformLocation(prog, k)]));
    vao = null;
  };
  // Spend a few milliseconds on the land; true once it is ready.
  let work = null;
  function grow(budget) {
    if (land) return true;
    work = work || build();
    const start = performance.now();
    while (performance.now() - start < budget) { const step = work.next(); if (step.done) { land = step.value; work = null; return true; } }
    return false;
  }
  function fill() {
    count = land.length / STRIDE;
    vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, land, gl.STATIC_DRAW);
    [3, 3, 3, 3, 1, 4].reduce((off, n, loc) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, STRIDE * 4, off * 4); return off + n; }, 0);
    gl.bindVertexArray(null);
  }

  /* ---------- every frame ---------- */
  const from = new Float32Array(16), touch = [0, 0, 0];
  let view = [1, 1, 0, 0];
  // True once the stones should give way to the land.
  api.broken = () => api.t > FORM;
  api.update = (dt, s) => {
    api.on = s.on;
    if (!vao && s.ready && grow(s.on ? 12 : 4)) fill();
    api.t = s.on ? (calm.matches ? TOTAL : Math.min(vao ? TOTAL : FORM, api.t + dt)) : calm.matches ? 0 : Math.max(0, Math.min(api.t, TOTAL) - dt * 3.2);
    // remember where the stones were when they broke
    if (!s.on || api.t <= FORM + 0.05 || !from[3]) s.stones.forEach((c, i) => from.set([...c.p, Math.max(c.size, s.on ? 0.1 : 0.05)], i * 4));
    let zoom = s.portrait ? mix(0.56, 0.86, clamp((s.W / s.H - 0.45) / 0.55)) : clamp(s.W / s.H / 1.5, 0.8, 1.12);
    let horizon = s.portrait ? -0.42 : -0.36;
    if (!s.portrait && s.H < 545) { zoom = 0.62; horizon = -0.62; } // a phone on its side
    if (s.portrait) {
      // the highest summit stays under the words, however much room they take
      const sky = 1 - 2 * s.words - 0.08, tall = (4 / 17) * FOCAL;
      zoom = Math.min(zoom, Math.max(0.36, (sky + 0.82) / tall));
      horizon = clamp(sky - tall * zoom, -0.82, horizon);
    }
    view = [(FOCAL * zoom * s.H) / s.W, FOCAL * zoom, (s.portrait ? -0.62 * (1 - clamp((s.W / s.H - 0.5) / 0.5)) : 0) - s.light[0] * 0.012, horizon - s.below * 0.7];
    const ease = 1 - Math.exp(-dt * 7);
    touch[2] = mix(touch[2], s.pointer.in && !calm.matches ? 1 : 0, ease);
    if (s.pointer.in) { const x = (s.pointer.x / s.W) * 2 - 1, y = 1 - (s.pointer.y / s.H) * 2, k = touch[2] < 0.05 ? 1 : ease; touch[0] = mix(touch[0], x, k); touch[1] = mix(touch[1], y, k); }
  };
  api.draw = (light, hue, gems) => {
    if (!vao || api.t <= FORM) return;
    const dark = isDark(), k = (api.t - FORM) / (TOTAL - FORM);
    gl.useProgram(prog); gl.bindVertexArray(vao);
    gl.uniform4fv(U.uFrom, from); gl.uniform4f(U.uView, ...view); gl.uniform4f(U.uTouch, ...touch, 0);
    gl.uniform1f(U.uT, k); gl.uniform1f(U.uDist, DIST); gl.uniform2f(U.uLight, light[0], light[1]);
    gl.uniform3fv(U.uSnow, dark ? oklch(0.95, 0.03, hue) : oklch(1, 0.01, hue));
    gl.uniform3fv(U.uRock, dark ? oklch(0.6, 0.1, hue) : oklch(0.86, 0.07, hue));
    gl.uniform3fv(U.uGround, dark ? oklch(0.36, 0.085, hue) : oklch(0.9, 0.06, hue));
    gl.uniform3fv(U.uShade, dark ? oklch(0.52, 0.1, hue) : oklch(0.68, 0.09, hue));
    gl.uniform3fv(U.uGem, gems);
    gl.drawArrays(gl.TRIANGLES, 0, count);
    gl.bindVertexArray(null);
    gl.clear(gl.DEPTH_BUFFER_BIT); // the stones, while they last, are in front
  };
  return api;
};
