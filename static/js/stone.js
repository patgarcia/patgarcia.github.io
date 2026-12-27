/*
  A cut stone with twenty faces, drawn with plain WebGL2.

  The solid is an icosahedron. Its faces are joined in a tree of hinges, so
  opening every hinge by its dihedral angle lays the solid flat as a
  tessellation. Projects fill the belt of ten faces and three of the caps;
  the seven remaining faces hold photos.
*/
(() => {
  "use strict";

  const root = document.documentElement;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  $("#year").textContent = new Date().getFullYear();

  /* ---------- theme ---------- */
  const themeButton = $("#theme");
  const isDark = () => root.dataset.theme === "dark";
  const showTheme = () => themeButton.setAttribute("aria-pressed", isDark());
  showTheme();
  themeButton.addEventListener("click", () => {
    root.dataset.theme = isDark() ? "light" : "dark";
    showTheme();
    paintFaces();
  });

  /* ---------- small maths ---------- */
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
  const middle = (a, b, c) => mul(add(add(a, b), c), 1 / 3);

  // quaternions are [x, y, z, w]
  const qAxis = (axis, angle) => { const s = Math.sin(angle / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]; };
  const qMul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
  const qUnit = (q) => { const n = Math.hypot(...q); return q.map((v) => v / n); };
  const qInv = (q) => [-q[0], -q[1], -q[2], q[3]];
  const qRot = (q, v) => { const t = mul(cross(q, v), 2); return add(add(v, mul(t, q[3])), cross(q, t)); };
  const qSlerp = (a, b, t) => {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    if (d < 0) { b = b.map((v) => -v); d = -d; }
    if (d > 0.9995) return qUnit(a.map((v, i) => mix(v, b[i], t)));
    const th = Math.acos(d), s = Math.sin(th);
    return a.map((v, i) => (v * Math.sin((1 - t) * th) + b[i] * Math.sin(t * th)) / s);
  };
  // rotation that carries the orthonormal frame (x, y, z) onto the world axes
  const qFromFrame = (x, y, z) => {
    const m = [x, y, z], t = x[0] + y[1] + z[2];
    let q;
    if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s, s / 4]; }
    else {
      const i = x[0] > y[1] && x[0] > z[2] ? 0 : y[1] > z[2] ? 1 : 2, j = (i + 1) % 3, k = (i + 2) % 3;
      const s = Math.sqrt(1 + m[i][i] - m[j][j] - m[k][k]) * 2;
      q = [0, 0, 0, (m[k][j] - m[j][k]) / s];
      q[i] = s / 4; q[j] = (m[j][i] + m[i][j]) / s; q[k] = (m[k][i] + m[i][k]) / s;
    }
    return qUnit(q);
  };

  /* ---------- the solid ---------- */
  const TAU = Math.PI * 2;
  const ringY = 1 / Math.sqrt(5), ringR = 2 / Math.sqrt(5);
  const ring = (k, half, y) => { const a = ((k + half) / 5) * TAU; return [Math.sin(a) * ringR, y, Math.cos(a) * ringR]; };
  const V = [[0, 1, 0], [0, -1, 0]];
  for (let k = 0; k < 5; k++) V.push(ring(k, 0, ringY));
  for (let k = 0; k < 5; k++) V.push(ring(k, 0.5, -ringY));
  const U = (k) => 2 + (k % 5), D = (k) => 7 + (k % 5);

  const faces = [];
  const face = (v, parent, hue) => {
    const [a, b, c] = v.map((i) => V[i]);
    if (dot(cross(sub(b, a), sub(c, a)), a) < 0) v = [v[0], v[2], v[1]];
    faces.push({ v, parent, hue, depth: 0, focus: 0, lift: 0 });
  };
  const HINGE_ROOT = 4;
  for (let i = 0; i < 10; i++) {
    const k = i >> 1;
    face(i % 2 ? [U(k + 1), D(k), D(k + 1)] : [U(k), U(k + 1), D(k)], i === HINGE_ROOT ? -1 : i < HINGE_ROOT ? i + 1 : i - 1, 200 + i * 36);
  }
  for (let k = 0; k < 5; k++) face([0, U(k), U(k + 1)], k * 2, 218 + k * 72);
  for (let k = 0; k < 5; k++) face([1, D(k), D(k + 1)], k * 2 + 1, 254 + k * 72);

  faces.forEach((f) => { for (let p = f; p.parent >= 0; p = faces[p.parent]) f.depth++; });
  const order = faces.map((_, i) => i).sort((a, b) => faces[a].depth - faces[b].depth);
  faces.forEach((f) => { if (f.parent >= 0) f.edge = f.v.filter((i) => faces[f.parent].v.includes(i)); });

  // Place every face for a given openness. Returns a rotation and offset per face.
  function hinge(verts, open) {
    const T = [], N = faces.map((f) => { const [a, b, c] = f.v.map((i) => verts[i]); return unit(cross(sub(b, a), sub(c, a))); });
    for (const i of order) {
      const f = faces[i];
      if (f.parent < 0) { T[i] = { q: [0, 0, 0, 1], p: [0, 0, 0] }; continue; }
      const a = verts[f.edge[0]], e = unit(sub(verts[f.edge[1]], a)), P = T[f.parent];
      const full = Math.atan2(dot(cross(N[i], N[f.parent]), e), dot(N[i], N[f.parent]));
      const q = qAxis(e, full * smooth(0, 1, open * 1.7 - f.depth * 0.1));
      T[i] = { q: qUnit(qMul(P.q, q)), p: add(qRot(P.q, sub(a, qRot(q, a))), P.p) };
    }
    return { T, N };
  }

  // Measure the flat layout once: its axes, centre, and each face's place in it.
  const flat = hinge(V, 1);
  const place = (i, v) => add(qRot(flat.T[i].q, v), flat.T[i].p);
  const centreOf = (i) => middle(...faces[i].v.map((j) => place(i, V[j])));
  const fz = flat.N[HINGE_ROOT];
  const fx = unit(sub(centreOf(8), centreOf(0)));
  const fy = cross(fz, fx);
  const flatQ = qFromFrame(fx, fy, fz);
  const EDGE = Math.hypot(...sub(V[2], V[3]));
  let lo = [9, 9], hi = [-9, -9];
  faces.forEach((f, i) => {
    f.local = f.v.map((j) => { const p = place(i, V[j]); return [dot(p, fx), dot(p, fy)]; });
    const xs = f.local.map((p) => p[0]), ys = f.local.map((p) => p[1]);
    const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    lo = [Math.min(lo[0], box[0]), Math.min(lo[1], box[1])];
    hi = [Math.max(hi[0], box[2]), Math.max(hi[1], box[3])];
    const mx = (box[0] + box[2]) / 2, my = (box[1] + box[3]) / 2;
    f.local = f.local.map((p) => [(p[0] - mx) / EDGE, (p[1] - my) / EDGE]);
    // the flat axes, seen from the folded solid: "upright" for this face
    const back = qInv(flat.T[i].q);
    f.x = qRot(back, fx); f.y = qRot(back, fy); f.n = qRot(back, fz);
    f.front = qFromFrame(f.x, f.y, f.n);
  });
  const flatCentre = add(add(mul(fx, (lo[0] + hi[0]) / 2), mul(fy, (lo[1] + hi[1]) / 2)), mul(fz, dot(centreOf(HINGE_ROOT), fz)));
  const NET_W = hi[0] - lo[0], NET_H = hi[1] - lo[1];

  /* ---------- what each face holds ---------- */
  const projects = $$(".project");
  const lives = $$(".life");
  projects.forEach((el, i) => { faces[i].el = el; faces[i].label = el.querySelector("h3").textContent; faces[i].src = el.dataset.facet; faces[i].loop = el.dataset.loop; });
  lives.forEach((el, i) => { const f = faces[projects.length + i]; f.life = el; f.label = el.textContent; f.src = el.dataset.facet; });

  /* ---------- WebGL ---------- */
  const canvas = $("#stone");
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!gl) { root.classList.add("no-stone"); return; }

  const VERT = `#version 300 es
  layout(location=0) in vec3 aPos; layout(location=1) in vec3 aBary; layout(location=2) in vec2 aLocal;
  uniform vec3 uCam; // focal x, focal y, distance
  out vec3 vPos; out vec3 vBary; out vec2 vLocal;
  void main() {
    vPos = aPos; vBary = aBary; vLocal = aLocal;
    float w = uCam.z - aPos.z;
    gl_Position = vec4(aPos.x * uCam.x, aPos.y * uCam.y, (w - uCam.z) * 0.2 * w, w);
  }`;

  const FRAG = `#version 300 es
  precision highp float;
  in vec3 vPos; in vec3 vBary; in vec2 vLocal;
  uniform vec3 uCam, uN, uX, uY, uColor;
  uniform vec2 uFit, uLight;
  uniform float uFocus, uSeed, uDark, uReady;
  uniform vec3 uDrift;
  uniform sampler2D uImg;
  out vec4 outColor;

  vec3 hash(vec3 p) {
    p = fract(p * vec3(.1031, .1030, .0973) + uSeed * .137);
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }
  // a dark room with two soft lamps and a bright floor line, for reflections
  float room(vec3 r) {
    float a = smoothstep(.45, .6, r.y) * smoothstep(.75, .55, abs(r.x + .15));
    float b = smoothstep(.62, .72, r.x) * smoothstep(.5, .3, abs(r.y));
    return a * .9 + b * .6 + smoothstep(.12, .0, abs(r.y + .45)) * .18;
  }

  void main() {
    bool front = gl_FrontFacing;
    vec3 N = front ? uN : -uN;
    vec3 view = normalize(vec3(0., 0., uCam.z) - vPos);
    float loose = 1. - uFocus;

    // each face is cut into sixteen smaller shards
    vec3 g = vBary * 4.;
    vec3 h = hash(floor(g) + 7. * uColor);
    vec3 cell = min(fract(g), 1. - fract(g));
    float inner = min(cell.x, min(cell.y, cell.z));
    float px = fwidth(g.x) + fwidth(g.y) + fwidth(g.z);
    float seam = 1. - smoothstep(0., px * .6, inner);
    float rim = min(vBary.x, min(vBary.y, vBary.z));
    float bevel = 1. - smoothstep(.0, .022, rim);

    vec3 Ns = normalize(N + (uX * (h.x - .5) + uY * (h.y - .5)) * .55 * loose);
    vec3 slope = uN + (uX * vBary.x + uY * (vBary.y - vBary.z)) * bevel * .6;
    if (front) Ns = normalize(mix(Ns, slope, bevel * .7));

    // the picture sits beneath the surface, bent by each shard
    vec2 tilt = vec2(dot(view, uX), dot(view, uY));
    vec2 uv = vLocal - tilt * mix(.05, .2, loose) + (h.xy - .5) * .3 * loose;
    uv = uv * uDrift.z + uDrift.xy;
    vec2 split = (tilt * .05 + (h.yz - .5) * .035) * loose;
    vec3 img = vec3(
      texture(uImg, (uv + split) * uFit + .5).r,
      texture(uImg, uv * uFit + .5).g,
      texture(uImg, (uv - split) * uFit + .5).b);
    float lum = dot(img, vec3(.3, .59, .11));

    vec3 glass = uColor * (.86 + .4 * (h.z - .5) + .3 * dot(Ns, normalize(vec3(uLight, 1.4))));
    vec3 seen = mix(glass * (.82 + .62 * lum), img, .12 + .16 * uFocus);
    seen = mix(seen, img, smoothstep(.35, 1., uFocus) * .97);
    vec3 col = mix(glass, seen, front ? uReady : 0.);
    if (!front) col = mix(col, vec3(1.), .12) * .85;

    float fres = pow(1. - clamp(dot(Ns, view), 0., 1.), 3.);
    vec3 r = reflect(-view, Ns);
    vec3 H = normalize(view + normalize(vec3(uLight * 1.2, 1.6)));
    float spec = pow(max(dot(Ns, H), 0.), 90.);
    float shine = mix(.3, 1., loose);
    col += room(r) * mix(.3, .2, uDark) * shine;
    col += spec * .75 * shine;
    col += fres * mix(vec3(1.), uColor, .4) * .4;
    col += seam * .16 * loose + bevel * mix(.1, .3, shine);

    float alpha = front ? mix(.9, 1., uFocus) : .82;
    outColor = vec4(clamp(col, 0., 1.) * alpha, alpha);
  }`;

  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };

  let uni, buffer, prog;
  const data = new Float32Array(faces.length * 3 * 8);
  function setup() {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    uni = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (o[k] = gl.getUniformLocation(prog, k))) });
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    bindStone();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.clearColor(0, 0, 0, 0);
    faces.forEach(loadFace);
  }

  function bindStone() {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([loc, size, off]) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 32, off);
    });
  }

  function loadFace(f) {
    f.ready = 0; f.loaded = false; f.fit = [1, 1]; f.stamp = -1;
    f.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, f.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));
    fetchFace(f);
  }
  // The stone is drawn before any of its pictures arrive. They come in once the
  // page itself is ready, a few at a time, or at once if a face is needed.
  const waiting = [];
  function fetchFace(f, now) {
    if (!now) { if (!waiting.includes(f)) waiting.push(f); if (document.readyState === "complete") nextFace(); return; }
    const at = waiting.indexOf(f);
    if (at < 0) return;
    waiting.splice(at, 1);
    const img = new Image();
    img.onload = () => { if (f.stamp < 0) paint(f, img, img.naturalWidth / img.naturalHeight); nextFace(); };
    img.onerror = nextFace;
    img.src = f.src;
  }
  function nextFace() { if (waiting.length) fetchFace(waiting[0], true); }
  addEventListener("load", () => { for (let i = 0; i < 4; i++) nextFace(); });
  function paint(f, picture, ratio) {
    gl.bindTexture(gl.TEXTURE_2D, f.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    // cover the triangle (1 wide, 0.866 tall) with the picture
    const tall = 0.866;
    f.ratio = ratio;
    f.fit = ratio > 1 / tall ? [1 / (tall * ratio), 1 / tall] : [1, ratio];
    f.loaded = true;
  }
  // Some faces hold a moving picture. It loads the first time its face comes
  // forward, and only plays while that face can be seen.
  function roll(f, on) {
    if (calm.matches || document.readyState !== "complete") on = false;
    if (on && !f.video) {
      const v = f.video = document.createElement("video");
      v.muted = v.loop = v.playsInline = true; v.preload = "auto"; v.src = f.loop;
    }
    const v = f.video;
    if (!v) return;
    if (on && v.paused) v.play().catch(() => {});
    if (!on && !v.paused) v.pause();
    if (on && v.readyState >= 2 && v.currentTime !== f.stamp) { f.stamp = v.currentTime; paint(f, v, v.videoWidth / v.videoHeight); }
  }

  /* ---------- the workshop ---------- */
  // Where a shard of the folded stone sits, so pieces can leave from and return
  // to the exact spot. Each face holds sixteen.
  const SPLIT = [];
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4 - a; b++) {
    const p = (i, j) => [i / 4, j / 4, (4 - i - j) / 4];
    SPLIT.push([p(a, b), p(a + 1, b), p(a, b + 1)]);
    if (a + b < 3) SPLIT.push([p(a + 1, b), p(a + 1, b + 1), p(a, b + 1)]);
  }
  const shards = window.createShards(gl, {
    home(i, out) {
      const f = i % 20, bits = SPLIT[Math.floor(i / 20) % 16];
      for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) {
        out[k * 3 + c] = 0;
        for (let v = 0; v < 3; v++) out[k * 3 + c] += bits[k][v] * data[(f * 3 + v) * 8 + c];
      }
    },
    homeColor: (i) => faces[i % 20].color,
    oklch, clamp, mix, FOCAL: 1 / Math.tan((15 * Math.PI) / 180), DIST: 6, isDark, calm,
    onHome() { gl.useProgram(prog); bindStone(); },
  });

  const companions = window.createCompanions(gl, {
    mix, add, sub, mul, dot, cross, unit, middle, qAxis, qMul, qUnit, qRot, qSlerp, qFromFrame, oklch, isDark, calm,
    FOCAL: 1 / Math.tan((15 * Math.PI) / 180), DIST: 6,
  });
  const latest = companions.list;
  const backdrop = window.createBackdrop(gl, { mix, calm });
  const photo = window.createPortrait(gl, { mix, clamp, oklch, calm, src: $("#me").dataset.photo });
  const mountains = window.createMountains(gl, { mix, clamp, add, sub, mul, dot, cross, unit, oklch, isDark, calm, FOCAL: 1 / Math.tan((15 * Math.PI) / 180), DIST: 6 });

  /* ---------- colour ---------- */
  function oklch(L, C, h) {
    const a = C * Math.cos((h * Math.PI) / 180), b = C * Math.sin((h * Math.PI) / 180);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map((v) => { v = clamp(v); return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055; });
  }
  // As on the first version of this site, dark mode is the negative of light.
  const gems = new Float32Array(24); // eight of the stone's colors, for the mountains
  function paintFaces() {
    faces.forEach((f) => {
      f.shown = f.hue + (isDark() ? 180 : 0);
      f.color = isDark() ? oklch(0.62, 0.2, f.shown) : oklch(0.74, 0.19, f.shown);
    });
    for (let i = 0; i < 8; i++) gems.set(faces[i * 2].color, i * 3);
  }

  /* ---------- view ---------- */
  const DIST = 6, FOCAL = 1 / Math.tan((15 * Math.PI) / 180);
  let W = 1, H = 1, viewW = 1, viewH = (2 * DIST) / FOCAL, portrait = false;
  function resize() {
    W = canvas.clientWidth; H = canvas.clientHeight;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    viewW = (viewH * W) / H;
    portrait = W <= H;
    fitWord();
    shards.resize(W, H);
  }

  /* ---------- wordmark: five syllables that turn like faces ---------- */
  const word = $(".word"), h1 = $("h1"), syllables = $$(".syl");
  const PHASE = [0, 1, 2, 3, 4].map((i) => (i * TAU) / 5);
  // stacked on two lines, each line balances itself so neither outgrows the screen
  const PHASE_STACKED = [0, TAU / 2, 0.9, 0.9 + TAU / 3, 0.9 + (2 * TAU) / 3];
  function setWord(angle) {
    const phase = portrait ? PHASE_STACKED : PHASE;
    syllables.forEach((s, i) => { s.style.fontStretch = (98 + 46 * Math.sin(angle + phase[i])).toFixed(1) + "%"; });
  }
  function fitWord() {
    h1.style.fontSize = "100px";
    word.style.display = "inline-block";
    let widest = 0;
    for (let a = 0; a < 10; a++) { setWord((a * TAU) / 10); widest = Math.max(widest, word.offsetWidth); }
    const size = ((W * (portrait ? 0.9 : 0.94)) / widest) * 100;
    h1.style.fontSize = Math.min(size, H * 0.34) + "px";
    root.style.setProperty("--word", h1.offsetHeight + "px");
  }

  /* ---------- state ---------- */
  const hero = $(".hero"), intro = $(".intro"), how = $(".how"), net = $(".net"), pin = $(".pin"), about = $("#about"), contact = $("#contact"), contactCopy = $("#contact .copy");
  let q = qUnit(qMul(qAxis([1, 0, 0], 0.35), qAxis([0, 1, 0], 0.4)));
  let velocity = [0, 0], turned = 0;
  let pos = null, size = 0, open = 0, hue = 210, seed = 1;
  let life = -1, hover = -1, focused = -1, starred = -1, screen = [];
  let cut = V.map(() => 0), cutTo = V.map(() => (Math.random() - 0.5) * 0.12);
  const pointer = { x: 0, y: 0, in: false, down: false, moved: 0, sx: 0, sy: 0 };
  let light = [-0.4, 0.8], glow = [0, 0], moon = -1;

  // Read the scroll position and say what the stone should be doing.
  function scene() {
    const mid = H / 2, s = { open: 0, focus: -1, star: -1, stage: "away", x: 0, y: 0, size: 1, spin: 1 };
    const inside = (el) => { const r = el.getBoundingClientRect(); return r.top <= mid && r.bottom > mid; };
    const beside = (words) => {
      if (portrait) {
        // fill whatever height the words leave free under the header
        const free = clamp(H * 0.95 - words - 74, H * 0.24, H * 0.42);
        s.y = viewH * (0.5 - (62 + free / 2) / H);
        s.size = Math.min(viewW * 0.44, (viewH * free) / H / 2.12);
      }
      else { s.x = viewW * 0.235; s.size = Math.min(viewH * 0.36, viewW * 0.215); }
    };
    const r = net.getBoundingClientRect();
    const p = clamp(-r.top / (r.height - H));
    s.star = latest.findIndex((c) => inside(c.el));
    if (inside(hero)) {
      s.stage = "orbit";
      s.y = viewH * 0.1;
      s.size = Math.min(viewH * 0.29, viewW * 0.22);
      if (portrait) {
        // sit between the two paragraphs, wherever they wrap to
        const from = intro.offsetTop + intro.offsetHeight, to = how.offsetTop;
        s.y = viewH * (0.5 - (from + to) / 2 / H);
        s.size = Math.min(viewW * 0.3, (viewH * (to - from)) / H / 2.5);
      }
    } else if (inside(net)) {
      s.open = smooth(0.04, 0.45, p) * (1 - smooth(0.84, 1, p));
      s.net = p;
      s.size = Math.min(viewH * 0.33, viewW * 0.4);
    } else {
      const i = projects.findIndex(inside);
      const words = (s.star >= 0 ? latest[s.star].el : i >= 0 ? projects[i] : inside(about) ? about : contact).querySelector(".copy");
      beside(words.offsetHeight + (i < 0 && s.star < 0 && !inside(about) ? H * 0.1 : 0));
      if (s.star >= 0) {
        // trade places: the companion takes the stage and the stone looks on
        s.anchor = [s.x, s.y]; s.big = s.size * (portrait ? 1 : 1.08);
        s.x += portrait ? viewW * 0.37 : viewW * 0.2; s.y += s.size * (portrait ? 0.72 : 0.95); s.size *= 0.2;
      } else if (i >= 0) s.focus = i;
      else if (inside(about) && life >= 0) s.focus = projects.length + life;
      else if (inside(about)) {
        // my photo takes the stage and the stone looks on
        s.photo = { x: s.x, y: s.y, size: s.size * 1.06 };
        s.x += portrait ? viewW * 0.35 : viewW * 0.19; s.y -= s.size * (portrait ? 0.78 : 0.86); s.size *= 0.2;
      }
      else if (inside(contact)) {
        // the stones gather once more, then break up and become the mountains
        s.land = true;
        if (portrait) { s.y = -viewH * 0.12; s.size = Math.min(viewW * 0.3, viewH * 0.13); } else s.size *= 0.7;
        if (mountains.broken() || calm.matches) { s.size = 0.001; s.gone = true; } else s.stage = "orbit";
      }
      else s.spin = 0;
    }
    pin.style.setProperty("--open", smooth(0.3, 0.42, p) * (1 - smooth(0.86, 0.95, p)));
    return s;
  }

  // On portrait screens the words pass over the stone, so fade them there.
  const copies = $$(".copy");
  function fadeCopy() {
    copies.forEach((c) => {
      if (!portrait || contact.contains(c)) { c.style.removeProperty("--seen"); return; }
      const r = c.getBoundingClientRect();
      c.style.setProperty("--seen", smooth(H * 0.12, H * 0.32, r.top + Math.max(0, r.height - H * 0.55)).toFixed(3));
    });
  }

  function pick(x, y) {
    let best = -1, depth = -Infinity;
    screen.forEach((t, i) => {
      const [a, b, c] = t.p;
      const side = (m, n) => (n[0] - m[0]) * (y - m[1]) - (n[1] - m[1]) * (x - m[0]);
      const s1 = side(a, b), s2 = side(b, c), s3 = side(c, a);
      const hit = (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
      if (hit && t.z > depth) { depth = t.z; best = i; }
    });
    return best;
  }

  /* ---------- hands ---------- */
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    if (shards.active) { shards.mark(e.clientX, e.clientY); return; }
    Object.assign(pointer, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, down: true, moved: 0, in: true });
    velocity = [0, 0];
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add("dragging");
  });
  addEventListener("pointermove", (e) => {
    const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y;
    pointer.x = e.clientX; pointer.y = e.clientY;
    pointer.in = e.pointerType !== "touch" && e.target === canvas;
    if (!pointer.down) return;
    pointer.moved = Math.max(pointer.moved, Math.hypot(e.clientX - pointer.sx, e.clientY - pointer.sy));
    const k = 5 / Math.min(W, H);
    turn(dx * k, dy * k);
    velocity = [mix(velocity[0], dx * k * 60, 0.4), mix(velocity[1], dy * k * 60, 0.4)];
  });
  const release = (e) => {
    if (!pointer.down) return;
    pointer.down = false;
    canvas.classList.remove("dragging");
    if (e.type === "pointerup" && pointer.moved < 6 && size > 0.02) {
      const i = pick(e.clientX, e.clientY), m = companions.pick(e.clientX, e.clientY, i >= 0);
      if (m >= 0) visitLatest(m);
      else if (i >= 0) visit(i);
    }
  };
  addEventListener("pointerup", release);
  addEventListener("pointercancel", release);
  document.addEventListener("pointerleave", () => { pointer.in = false; });

  function turn(yaw, pitch) {
    q = qUnit(qMul(qMul(qAxis([0, 1, 0], yaw), qAxis([1, 0, 0], pitch)), q));
    turned += yaw;
  }

  function visit(i) {
    const f = faces[i];
    if (i === focused && f.el) { location.href = f.el.querySelector(".actions a").href; return; }
    if (f.life) showLife(i - projects.length);
    (f.el || about).scrollIntoView({ block: portrait ? "end" : "center", behavior: calm.matches ? "auto" : "smooth" });
  }
  function visitLatest(m) {
    const { el } = latest[m];
    if (starred === m) el.querySelector("[data-watch], .actions a").click();
    else el.scrollIntoView({ block: portrait ? "end" : "center", behavior: calm.matches ? "auto" : "smooth" });
  }
  $$(".moon").forEach((a, m) => a.addEventListener("click", (e) => { e.preventDefault(); visitLatest(m); }));
  function showLife(i) {
    life = i;
    lives.forEach((b, j) => b.setAttribute("aria-pressed", j === i));
    $("#me").setAttribute("aria-pressed", i < 0);
  }
  lives.forEach((b, i) => b.addEventListener("click", () => showLife(i)));
  $("#me").addEventListener("click", () => showLife(-1));
  showLife(-1);

  $("#recut").addEventListener("click", () => {
    cutTo = V.map(() => (Math.random() - 0.5) * 0.52);
    seed = 1 + Math.random() * 50;
    if (!calm.matches) velocity = [6, 1.5];
  });

  /* ---------- frame ---------- */
  const tip = $("#tip");
  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    const ease = (rate) => 1 - Math.exp(-dt * rate);
    const s = scene();
    focused = s.focus; starred = s.star;
    fadeCopy();

    open = mix(open, s.open, ease(9));
    if (s.net !== undefined || open > 0.01) {
      // lay the net out to fill the width; on narrow screens, pan along it
      const wide = Math.min((viewW * 0.94) / NET_W, (viewH * 0.74) / NET_H);
      const big = portrait ? (viewH * 0.44) / NET_H : wide;
      s.size = mix(s.size, big, open);
      if (portrait && s.net !== undefined) s.x = open * mix(1, -1, smooth(0.35, 0.85, s.net)) * Math.max(0, (NET_W * big - viewW * 0.9) / 2);
      s.y = mix(s.y, viewH * (portrait ? 0.08 : 0.075), open);
    }
    if (!pos) { pos = [s.x, s.y]; size = s.size * (calm.matches ? 1 : 0.2); }
    pos = [mix(pos[0], s.x, ease(5)), mix(pos[1], s.y, ease(5))];
    size = mix(size, s.size, ease(open > 0.05 || s.gone ? 9 : 4));
    cut = cut.map((c, i) => mix(c, cutTo[i], ease(4)));
    seed = calm.matches ? Math.round(seed) : seed;

    // orientation
    if (!pointer.down) {
      velocity = velocity.map((v) => v * Math.exp(-dt * 2.2));
      const idle = calm.matches || s.focus >= 0 ? 0 : 0.28 * s.spin;
      turn((velocity[0] + idle) * dt * (1 - open), velocity[1] * dt * (1 - open));
      if (s.focus >= 0) q = qSlerp(q, faces[s.focus].front, calm.matches ? 1 : ease(4.5));
    }
    const px = pointer.in ? (pointer.x / W - 0.5) * 2 : 0, py = pointer.in ? (pointer.y / H - 0.5) * 2 : 0;
    light = [mix(light[0], px * 1.2 - 0.3, ease(4)), mix(light[1], 0.7 - py, ease(4))];
    const lean = s.focus >= 0 ? 1 : 0.4;
    const tilt = calm.matches ? qAxis([0, 1, 0], -0.16 * lean)
      : qMul(qAxis([0, 1, 0], (light[0] * 0.14 - 0.18) * lean * (1 - open * 0.6)), qAxis([1, 0, 0], (0.24 - light[1] * 0.12) * lean * (1 - open * 0.6)));
    const R = qUnit(qMul(tilt, qSlerp(q, flatQ, smooth(0, 0.85, open))));

    // geometry
    const verts = V.map((v, i) => mul(v, 1 + cut[i] * (1 - smooth(0, 0.6, open))));
    const { T } = hinge(verts, open);
    const centre = mul(flatCentre, smooth(0, 1, open));
    const world = (v) => { const w = mul(qRot(R, sub(v, centre)), size); return [w[0] + pos[0], w[1] + pos[1], w[2]]; };

    hover = !shards.active && !s.gone && pointer.in && !(pointer.down && pointer.moved > 6) ? pick(pointer.x, pointer.y) : -1;
    canvas.classList.toggle("over", hover >= 0);

    companions.update(dt, now, {
      W, H, viewW, viewH, portrait, light, stage: s.stage, focused: s.star, hidden: shards.active,
      anchor: s.anchor || pos, size: s.big || 0, main: size,
    });
    const unitPx = H / viewH;
    photo.update(dt, now, {
      ...(s.photo || {}), on: !!s.photo && !shards.active, near: about.getBoundingClientRect().top < H * 2.5, light,
      pointer: { in: pointer.in, x: (pointer.x - W / 2) / unitPx, y: (H / 2 - pointer.y) / unitPx },
    });
    mountains.update(dt, {
      on: !!s.land && !shards.active, ready: document.readyState === "complete" && scrollY > H * 0.5, below: Math.max(0, (contact.getBoundingClientRect().bottom - H) / H),
      words: (contactCopy.offsetTop + contactCopy.offsetHeight - contact.offsetHeight + H) / H,
      W, H, portrait, light, pointer, stones: [{ p: [...pos, 0], size }, ...latest],
    });
    canvas.classList.toggle("land", !!s.gone);
    moon = shards.active || s.gone || !pointer.in || (pointer.down && pointer.moved > 6) ? -1 : companions.pick(pointer.x, pointer.y, hover >= 0);
    companions.over = moon;
    if (moon >= 0) { hover = -1; canvas.classList.add("over"); }

    if (s.focus >= 0) fetchFace(faces[s.focus], true);
    if (hover >= 0) fetchFace(faces[hover], true);
    faces.forEach((f, i) => { if (f.loop) roll(f, !shards.active && (i === s.focus || i === hover || f.focus > 0.25)); });

    let nearest = 0, nearestZ = -2;
    screen = faces.map((f, i) => {
      const aim = i === s.focus ? 1 : i === hover ? 0.9 : s.focus >= 0 ? 0 : 0.5 * open;
      f.focus = mix(f.focus, aim, ease(5));
      f.lift = mix(f.lift, i === hover && open > 0.5 ? 0.14 : 0, ease(8));
      f.ready = mix(f.ready, f.loaded ? 1 : 0, ease(3));
      const [a, b, c] = f.v.map((j) => verts[j]);
      const n = unit(cross(sub(b, a), sub(c, a))), m = middle(a, b, c);
      const pts = [a, b, c].map((v) => {
        v = add(add(m, mul(sub(v, m), 0.985)), mul(n, f.lift));
        return world(add(qRot(T[i].q, v), T[i].p));
      });
      f.wn = unit(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
      const turnTo = qMul(R, T[i].q);
      f.wx = qRot(turnTo, f.x); f.wy = qRot(turnTo, f.y);
      pts.forEach((p, k) => {
        const o = (i * 3 + k) * 8;
        data.set(p, o);
        data.set([+(k === 0), +(k === 1), +(k === 2)], o + 3);
        data.set(f.local[k], o + 6);
      });
      if (f.wn[2] > nearestZ) { nearestZ = f.wn[2]; nearest = i; }
      return {
        z: middle(...pts)[2],
        p: pts.map((p) => { const d = DIST - p[2]; return [((p[0] * FOCAL * H) / W / d + 1) * W / 2, (1 - (p[1] * FOCAL) / d) * H / 2]; }),
      };
    });

    // the room takes the colour of the face in front
    if (s.star >= 0 && !shards.active) hue += ((((latest[s.star].hue - hue) % 360) + 540) % 360 - 180) * ease(4);
    if (s.photo && !shards.active) hue += ((((photo.hue - hue) % 360) + 540) % 360 - 180) * ease(4);
    const lead = shards.active || s.star >= 0 || s.photo ? -1 : s.focus >= 0 ? s.focus : open > 0.4 ? hover : nearest;
    if (lead >= 0) {
      const d = ((((faces[lead].shown - hue) % 360) + 540) % 360) - 180;
      hue += d * ease(s.focus >= 0 ? 4 : 1.6);
    }
    root.style.setProperty("--h", (((hue % 360) + 360) % 360).toFixed(1));
    glow = glow.map((g, i) => mix(g, (s.anchor || pos)[i], ease(5)));
    root.style.setProperty("--gx", (50 + (glow[0] / viewW) * 100).toFixed(1) + "%");
    root.style.setProperty("--gy", (50 - (glow[1] / viewH) * 100).toFixed(1) + "%");
    if (scrollY < H) setWord(calm.matches ? 0.6 : turned);

    tip.style.opacity = hover >= 0 && !(hover === s.focus && faces[hover].life) ? 1 : 0;
    if (hover >= 0) {
      const says = (hover === s.focus ? "Open " : "") + faces[hover].label;
      if (tip.textContent !== says) tip.textContent = says;
      const left = Math.min(pointer.x + 18, W - tip.offsetWidth - 12);
      tip.style.transform = `translate(${left}px, ${pointer.y + 20}px)`;
    }

    if (shards.active) {
      if (shards.hue !== null) hue += ((((shards.hue - hue) % 360) + 540) % 360 - 180) * ease(1.5);
      shards.frame(dt, now, { W, H, viewW, viewH, light, pointer });
    } else {
      const front = s.focus >= 0 ? faces[s.focus] : s.star >= 0 ? latest[s.star] : null;
      draw(dt, now, front);
    }
  }

  function draw(dt, now, front) {
    if (gl.isContextLost()) return;
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    faces.forEach((f) => { f.tint = f.color; });
    backdrop.draw([...faces, ...latest], front, dt, now, { light, portrait, dark: isDark() });
    mountains.draw(light, hue, gems);
    companions.draw([(FOCAL * H) / W, FOCAL, DIST], light);
    photo.draw([(FOCAL * H) / W, FOCAL, DIST], light);
    if (size < 0.01) return;
    gl.useProgram(prog); bindStone();
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    gl.uniform3f(uni.uCam, (FOCAL * H) / W, FOCAL, DIST);
    gl.uniform2f(uni.uLight, light[0], light[1]);
    gl.uniform1f(uni.uSeed, seed);
    gl.uniform1f(uni.uDark, isDark() ? 1 : 0);
    faces.map((_, i) => i).sort((a, b) => screen[a].z - screen[b].z).forEach((i) => {
      const f = faces[i];
      gl.bindTexture(gl.TEXTURE_2D, f.tex);
      gl.uniform3fv(uni.uN, f.wn); gl.uniform3fv(uni.uX, f.wx); gl.uniform3fv(uni.uY, f.wy);
      gl.uniform3fv(uni.uColor, f.color);
      gl.uniform2fv(uni.uFit, f.fit);
      gl.uniform1f(uni.uFocus, f.focus);
      gl.uniform1f(uni.uReady, f.ready);
      // a still picture drifts, the way a slow camera would
      const t = now / 1000 + i * 9, d = f.loop || calm.matches ? 0 : f.focus;
      gl.uniform3f(uni.uDrift, Math.sin(t * 0.45) * 0.07 * d, Math.sin(t * 0.31 + 1) * 0.05 * d, 1 - (0.14 + 0.1 * Math.sin(t * 0.38)) * d);
      gl.drawArrays(gl.TRIANGLES, i * 3, 3);
    });
  }

  try { setup(); shards.setup(); companions.setup(); photo.setup(); mountains.setup(); backdrop.setup(); bindStone(); gl.useProgram(prog); } catch (e) { console.error(e); root.classList.add("no-stone"); return; }
  canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
  canvas.addEventListener("webglcontextrestored", () => { setup(); shards.setup(); companions.setup(); photo.setup(); mountains.setup(); backdrop.setup(); bindStone(); gl.useProgram(prog); });
  paintFaces();
  hue = faces[0].shown;
  resize();
  addEventListener("resize", resize);
  if (document.fonts) document.fonts.ready.then(fitWord);
  requestAnimationFrame(frame);
  // the first version of this site used ?interactive to open straight into the workshop
  if (new URLSearchParams(location.search).has("interactive") || (history.state && history.state.shattered)) setTimeout(() => shards.open(), 900);
})();
