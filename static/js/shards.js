/*
  The workshop: the stone breaks into triangles, which fly out and settle into
  a tessellation you can shape with levers. It replaces the interactive
  tessellate from the first version of this site.

  Every piece is a spring. Levers only move the targets, so any change, at any
  moment, is animated by the same few lines of physics.
*/
window.createShards = (gl, tools) => {
  "use strict";
  const { home, homeColor, oklch, clamp, mix, FOCAL, DIST, isDark, calm, onHome } = tools;

  const $ = (s) => document.querySelector(s);
  const MAX = 2000, STRIDE = 13;
  const START = { size: 90, pieces: 320, stretch: 50, distort: 0, burst: 0 };
  const form = $("#levers"), panel = $("#workshop"), opener = $("#shatter");
  const lever = { ...START };
  const api = { active: false, hue: null };

  let W = 1, H = 1, unit = 1, viewW = 1, viewH = 1, view = null;
  let leaving = 0, began = 0, count = 0, hovered = -1, seeds = [];
  const verts = new Float32Array(MAX * 3 * STRIDE);
  const spot = new Float32Array(9);

  // Per piece: centre, velocity, corner offsets, spin, and where all that is heading.
  const pieces = Array.from({ length: MAX }, () => ({
    c: [0, 0, 0], v: [0, 0, 0], o: new Float32Array(9), spin: 0, vs: 0, show: 0,
    tc: [0, 0, 0], to: new Float32Array(9), axis: [1, 0, 0], wait: 0, r: [0, 0, 0],
    hue: 0, color: [1, 1, 1], now: [1, 1, 1], marked: false, over: 0, dim: 0, px: new Float32Array(6),
  }));

  /* ---------- drawing ---------- */
  let prog, buffer, uCam, uLight, uDark;
  const VERT = `#version 300 es
  layout(location=0) in vec3 aPos; layout(location=1) in vec3 aBary; layout(location=2) in vec3 aN;
  layout(location=3) in vec4 aColor;
  uniform vec3 uCam; out vec3 vPos; out vec3 vBary; out vec3 vN; out vec4 vColor;
  void main() {
    vPos = aPos; vBary = aBary; vN = aN; vColor = aColor;
    float w = max(uCam.z - aPos.z, .05);
    gl_Position = vec4(aPos.x * uCam.x, aPos.y * uCam.y, 0., w);
  }`;
  const FRAG = `#version 300 es
  precision highp float;
  in vec3 vPos; in vec3 vBary; in vec3 vN; in vec4 vColor;
  uniform vec3 uCam; uniform vec2 uLight; uniform float uDark; out vec4 outColor;
  void main() {
    vec3 N = normalize(vN); if (N.z < 0.) N = -N;
    vec3 view = normalize(vec3(0., 0., uCam.z) - vPos);
    vec3 lamp = normalize(vec3(uLight * 1.2, 1.6));
    vec3 r = reflect(-view, N);
    float soft = smoothstep(.45, .62, r.y) * smoothstep(.75, .5, abs(r.x + .15));
    float spec = pow(max(dot(N, normalize(view + lamp)), 0.), 70.);
    float fres = pow(1. - clamp(dot(N, view), 0., 1.), 3.);
    vec3 col = vColor.rgb * (.72 + .36 * dot(N, lamp));
    col += soft * mix(.35, .22, uDark) + spec * .3 + fres * .35;
    float edge = min(vBary.x, min(vBary.y, vBary.z)), px = fwidth(edge);
    col += (1. - smoothstep(px, px * 2.5, edge)) * .22;
    float a = vColor.a * smoothstep(0., px, edge + px * .5);
    outColor = vec4(clamp(col, 0., 1.) * a, a);
  }`;
  api.setup = () => {
    const make = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    prog = gl.createProgram();
    gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    uCam = gl.getUniformLocation(prog, "uCam"); uLight = gl.getUniformLocation(prog, "uLight"); uDark = gl.getUniformLocation(prog, "uDark");
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, verts.byteLength, gl.DYNAMIC_DRAW);
  };
  function bind() {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    [[0, 3, 0], [1, 3, 12], [2, 3, 24], [3, 4, 36]].forEach(([loc, size, off]) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, STRIDE * 4, off);
    });
  }

  /* ---------- the tessellation ---------- */
  // A steady random number for a place on the grid, so levers never reshuffle it.
  const at = (i, j, n) => { const s = Math.sin(i * 127.1 + j * 311.7 + n * 74.7) * 43758.5453; return s - Math.floor(s); };

  // Triangles fill a grid outwards from the middle. Moving shared corners, not
  // triangles, keeps the tessellation free of gaps however far it is distorted.
  function layout() {
    const e = lever.size, h = e * 0.866 * (lever.stretch / 50), n = lever.pieces, wob = lever.distort / 100;
    const cy = panelTop() / 2, cx = W / 2, aspect = clamp(W / Math.max(1, cy * 2), 0.4, 2.6);
    const corner = (i, j) => [
      (i + (j & 1 ? 0.5 : 0)) * e + (at(i, j, 1) - 0.5) * e * 0.95 * wob,
      j * h + (at(i, j, 2) - 0.5) * h * 0.95 * wob,
    ];
    const reach = Math.sqrt((n * e * h) / 2 / Math.PI) * 1.7 + e * 2;
    const nj = Math.ceil(reach / Math.sqrt(aspect) / h) + 1, ni = Math.ceil((reach * Math.sqrt(aspect)) / e) + 1;
    const list = [];
    for (let j = -nj; j < nj; j++) for (let i = -ni; i < ni; i++) {
      const s = j & 1 ? 1 : 0;
      const a = [i, j], b = [i + 1, j], c = [i + s, j + 1], d = [i + s + 1, j + 1];
      list.push([a, b, c, 0], [b, d, c, 1]);
    }
    list.forEach((t) => {
      t.p = [corner(...t[0]), corner(...t[1]), corner(...t[2])];
      const x = (t.p[0][0] + t.p[1][0] + t.p[2][0]) / 3, y = (t.p[0][1] + t.p[1][1] + t.p[2][1]) / 3;
      t.x = x; t.y = y; t.id = [t[0][0], t[0][1], t[3]];
      t.far = Math.hypot(x / Math.sqrt(aspect), y * Math.sqrt(aspect)) + (at(t.id[0], t.id[1], 5 + t[3]) - 0.5) * e * 1.3;
    });
    list.sort((a, b) => a.far - b.far);
    for (let i = 0; i < MAX; i++) {
      const p = pieces[i], t = list[i], shown = i < n && !!t;
      p.live = shown;
      if (!shown) continue;
      p.tc[0] = (t.x + cx - W / 2) * unit; p.tc[1] = (H / 2 - (cy - t.y)) * unit;
      for (let k = 0; k < 3; k++) {
        p.to[k * 3] = (t.p[k][0] - t.x) * unit; p.to[k * 3 + 1] = (t.p[k][1] - t.y) * unit; p.to[k * 3 + 2] = 0;
      }
      p.hue = 200 + ((t.x + t.y * 0.45) / W) * 420 + (at(t.id[0], t.id[1], 9 + t[3]) - 0.5) * 34;
    }
    count = Math.max(count, n);
  }
  const panelTop = () => (panel.hidden ? H : H - panel.offsetHeight);
  function paint() {
    pieces.forEach((p, i) => {
      const h = p.hue + (isDark() ? 180 : 0), l = (at(i, 3, 3) - 0.5) * 0.12;
      p.color = isDark() ? oklch(0.6 + l, 0.2, h) : oklch(0.76 + l, 0.18, h);
      p.neg = isDark() ? oklch(0.78, 0.17, h + 180) : oklch(0.62, 0.22, h + 180);
    });
  }

  /* ---------- levers ---------- */
  const names = Object.keys(START);
  function show() {
    names.forEach((k) => {
      const r = form.elements[k];
      r.value = lever[k];
      r.style.setProperty("--at", ((r.value - r.min) / (r.max - r.min)) * 100 + "%");
      r.previousElementSibling.textContent = r.value;
    });
  }
  function set(values) { Object.assign(lever, values); show(); layout(); paint(); }
  form.addEventListener("submit", (e) => e.preventDefault());
  form.addEventListener("input", (e) => set({ [e.target.name]: Number(e.target.value) }));

  // By default 320 pieces, every shard of the stone, cover most of the screen.
  const roomy = () => clamp(Math.round(Math.sqrt((W * panelTop() * 1.02) / (320 * 0.433))), 40, 260);
  $("#again").addEventListener("click", () => {
    pieces.forEach((p) => { p.marked = false; });
    set({ ...START, size: roomy() });
  });

  /* ---------- breaking and mending ---------- */
  const inHistory = () => !!(history.state && history.state.shattered);
  api.open = (instant) => {
    if (api.active) return;
    scrollTo({ top: 0, behavior: "instant" });
    // a step of its own in the browser's history, so Back mends the stone
    if (!inHistory()) {
      history.scrollRestoration = "manual"; // Safari would jump to the last #section on the way back
      history.pushState({ shattered: true }, "");
    }
    document.documentElement.classList.add("in-pieces");
    panel.hidden = false;
    feed.refresh();
    api.active = true; leaving = 0; began = performance.now(); count = 0;
    set({ ...START, size: roomy() });
    pieces.forEach((p, i) => {
      home(i, spot);
      const gone = i >= 320;
      for (let c = 0; c < 3; c++) p.c[c] = (spot[c] + spot[3 + c] + spot[6 + c]) / 3;
      for (let k = 0; k < 9; k++) p.o[k] = spot[k] - p.c[k % 3];
      const a = Math.random() * 6.283, z = Math.random() * 2 - 1, s = Math.sqrt(1 - z * z);
      p.axis = [Math.cos(a) * s, Math.sin(a) * s, z];
      p.r = [Math.random() - 0.5, Math.random() - 0.5, Math.random()];
      const n = Math.hypot(...p.c) || 1, push = 2.6 + Math.random() * 3.4;
      p.v = instant || calm.matches ? [0, 0, 0] : [(p.c[0] / n) * push * 1.4 + p.r[0], (p.c[1] / n) * push * 1.2 + p.r[1], Math.random() * 3.2 - 0.4];
      p.vs = instant || calm.matches ? 0 : 5 + Math.random() * 9;
      p.now = [...homeColor(i)];
      p.spin = 0; p.marked = false; p.over = 0; p.dim = 0;
      p.show = gone ? 0 : 1;
      p.wait = instant || calm.matches ? 0 : 0.42 + (p.tc[0] / viewW + 0.5) * 0.55 + Math.random() * 0.25;
    });
    form.elements.size.focus({ preventScroll: true });
  };
  api.close = () => {
    if (!api.active || leaving) return;
    leaving = performance.now();
    pieces.forEach((p) => { p.wait = calm.matches ? 0 : Math.random() * 0.3; });
    document.documentElement.classList.remove("in-pieces");
    panel.hidden = true;
    if (inHistory()) history.back(); // closed with Escape or the button: give the step back
  };
  function done() {
    api.active = false; api.hue = null; hovered = -1;
    onHome();
    opener.focus({ preventScroll: true });
    if (inHistory()) api.open(); // Forward was pressed while the stone was mending
  }
  opener.addEventListener("click", () => api.open());
  $("#rebuild").addEventListener("click", api.close);
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) api.close(); });

  // Back does what Escape does: an open photo folds away first, then the stone mends.
  addEventListener("popstate", () => {
    if (inHistory()) { api.open(); return; }
    setTimeout(() => { if (!inHistory()) history.scrollRestoration = "auto"; }, 300);
    if (!api.active) return;
    const stay = () => scrollTo({ top: 0, behavior: "instant" });
    requestAnimationFrame(stay); setTimeout(stay, 60);
    if (leaving) return;
    if (feed.close()) history.pushState({ shattered: true }, "");
    else api.close();
  });

  /* ---------- pointing ---------- */
  function pick(x, y) {
    for (let i = count - 1; i >= 0; i--) {
      const p = pieces[i].px;
      if (pieces[i].show < 0.5) continue;
      const side = (a, b) => (p[b] - p[a]) * (y - p[a + 1]) - (p[b + 1] - p[a + 1]) * (x - p[a]);
      const s1 = side(0, 2), s2 = side(2, 4), s3 = side(4, 0);
      if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)) return i;
    }
    return -1;
  }
  // With the Instagram feed at hand a piece opens a photo; without it, a click marks the piece.
  const feed = window.createFeed({ calm, onNews: () => { if (api.active && !leaving) ripple(0, 0, 1.4); } });
  const waves = [];
  function ripple(x, y, size) {
    if (calm.matches) return;
    waves.push({ x, y, size, t: performance.now() });
    if (waves.length > 5) waves.shift();
  }
  api.mark = (x, y) => {
    const i = pick(x, y);
    if (i < 0) return;
    const p = pieces[i];
    ripple(p.c[0], p.c[1], 1);
    if (feed.ready) { p.marked = true; feed.open(i, [...p.px]); } else p.marked = !p.marked;
  };

  /* ---------- every frame ---------- */
  const corners = new Float32Array(9);
  api.resize = (w, h) => {
    W = w; H = h; viewH = (2 * DIST) / FOCAL; viewW = (viewH * W) / H; unit = viewH / H;
    if (api.active && !leaving) layout(), paint();
  };
  let lastTheme = null;
  api.frame = (dt, now, state) => {
    view = state;
    if (lastTheme !== isDark()) { lastTheme = isDark(); paint(); }
    const age = (now - (leaving || began)) / 1000;
    const { pointer, light } = state;
    const burst = leaving ? 0 : lever.burst / 100;
    const mx = (pointer.x - W / 2) * unit, my = (H / 2 - pointer.y) * unit, near = pointer.in && !leaving && age > 1.4;
    hovered = near ? pick(pointer.x, pointer.y) : -1;
    api.hue = hovered >= 0 ? pieces[hovered].hue + (isDark() ? 180 : 0) : null;
    const follow = 1 - Math.exp(-dt * 9);
    let far = 0, n = 0;

    for (let i = 0; i < count; i++) {
      const p = pieces[i], pulled = age > p.wait;
      if (leaving) {
        home(i, spot);
        for (let c = 0; c < 3; c++) p.tc[c] = (spot[c] + spot[3 + c] + spot[6 + c]) / 3;
        for (let k = 0; k < 9; k++) p.to[k] = spot[k] - p.tc[k % 3];
      }
      const wanted = leaving ? (i < 320 ? 1 : 0) : p.live ? 1 : 0;
      p.show += (wanted - p.show) * (1 - Math.exp(-dt * (wanted ? 5 : 8)));
      if (p.show < 0.01 && !wanted) { p.show = 0; if (!leaving) { p.c[0] = p.tc[0]; p.c[1] = p.tc[1]; } continue; }

      // burst lever: outwards, towards you, and tumbling
      const tx = p.tc[0] * (1 + burst * 0.55) + p.r[0] * burst * 0.7;
      const ty = p.tc[1] * (1 + burst * 0.55) + p.r[1] * burst * 0.7;
      let tz = p.tc[2] + (leaving ? 0 : burst * (p.r[2] * 3.4 - 1.2));
      if (!leaving) tz = tz - p.tc[2];

      // the pointer lifts nearby pieces like a hand under a cloth
      let lift = 0, lx = 0, ly = 0;
      if (near) {
        const dx = p.c[0] - mx, dy = p.c[1] - my, g = Math.exp(-(dx * dx + dy * dy) * 9);
        lift = g * 0.16; lx = dy * g * 2.6; ly = -dx * g * 2.6;
      }
      if (!leaving) for (const w of waves) {
        const dx = p.c[0] - w.x, dy = p.c[1] - w.y, d = Math.hypot(dx, dy), off = d - ((now - w.t) / 1000) * 2.6;
        const g = Math.exp(-off * off * 22 - d * 0.55) * w.size;
        lift += g * 0.42; lx += (dy / (d + 0.05)) * g * 1.5; ly -= (dx / (d + 0.05)) * g * 1.5;
      }
      if (calm.matches && !burst) {
        p.c[0] = tx; p.c[1] = ty; p.c[2] = tz; p.spin = 0; p.vs = 0;
        p.o.set(p.to);
      } else {
        const k = pulled ? (leaving ? 70 : 38) : 0, d = pulled ? (leaving ? 14 : 9.5) : 1.6;
        const target = [tx, ty, tz + lift];
        for (let c = 0; c < 3; c++) {
          p.v[c] += ((target[c] - p.c[c]) * k - p.v[c] * d) * dt;
          p.c[c] += p.v[c] * dt;
        }
        p.c[2] = Math.min(p.c[2], 4.6);
        const turns = Math.round(p.spin / 6.28318) * 6.28318;
        const rest = burst > 0.001 ? turns + burst * (1.2 + p.r[2] * 2.4) + burst * Math.sin(now / 1400 + i) * 0.25 : turns;
        p.vs += ((rest - p.spin) * k * 0.8 - p.vs * (pulled ? 9 : 0.4)) * dt;
        p.spin += p.vs * dt;
        if (pulled) for (let q = 0; q < 9; q++) p.o[q] += (p.to[q] - p.o[q]) * follow;
      }
      far = Math.max(far, Math.abs(p.c[0] - tx) + Math.abs(p.c[1] - ty) + Math.abs(p.c[2] - tz));

      // turn the corners about the piece's own axis, then lean with the pointer
      const s = Math.sin(p.spin), co = Math.cos(p.spin), [ax, ay, az] = p.axis;
      const scale = p.show * (1 - burst * 0.12);
      for (let q = 0; q < 9; q += 3) {
        const x = p.o[q] * scale, y = p.o[q + 1] * scale, z = p.o[q + 2] * scale, dot = (ax * x + ay * y + az * z) * (1 - co);
        const X = x * co + (ay * z - az * y) * s + ax * dot, Y = y * co + (az * x - ax * z) * s + ay * dot, Z = z * co + (ax * y - ay * x) * s + az * dot;
        corners[q] = X; corners[q + 1] = Y; corners[q + 2] = Z + (Y * lx + X * -ly) * 0.6;
      }
      const ux = corners[3] - corners[0], uy = corners[4] - corners[1], uz = corners[5] - corners[2];
      const wx = corners[6] - corners[0], wy = corners[7] - corners[1], wz = corners[8] - corners[2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      const len = Math.hypot(nx, ny, nz) || 1, flip = nz < 0 ? -1 : 1;
      // each piece is cut at a very slightly different angle, so light catches it alone
      nx = (nx / len) * flip + p.r[0] * 0.34; ny = (ny / len) * flip + p.r[1] * 0.34; nz = (nz / len) * flip;

      p.over += ((i === hovered ? 1 : 0) - p.over) * (1 - Math.exp(-dt * 14));
      p.dim += ((p.marked ? 1 : 0) - p.dim) * follow;
      const dark = 1 - p.dim * 0.72, hueTo = leaving ? homeColor(i) : p.color;
      if (pulled) for (let c = 0; c < 3; c++) p.now[c] = mix(p.now[c], hueTo[c], follow * 0.6);
      for (let q = 0; q < 3; q++) {
        const o = (n * 3 + q) * STRIDE, x = p.c[0] + corners[q * 3], y = p.c[1] + corners[q * 3 + 1], z = p.c[2] + corners[q * 3 + 2];
        verts[o] = x; verts[o + 1] = y; verts[o + 2] = z;
        verts[o + 3] = q === 0; verts[o + 4] = q === 1; verts[o + 5] = q === 2;
        verts[o + 6] = nx; verts[o + 7] = ny; verts[o + 8] = nz;
        for (let c = 0; c < 3; c++) verts[o + 9 + c] = mix(p.now[c] * dark, p.neg[c], p.over);
        verts[o + 12] = Math.min(1, p.show * 1.5) * 0.92;
        const w = Math.max(DIST - z, 0.05);
        p.px[q * 2] = W / 2 + (x * DIST) / w / unit; p.px[q * 2 + 1] = H / 2 - (y * DIST) / w / unit;
      }
      n++;
    }
    render(n, light);
    if (leaving && (age > 1.9 || (age > 0.6 && far < 0.02))) done();
  };
  function render(n, light) {
    gl.useProgram(prog); bind();
    gl.disable(gl.DEPTH_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts, 0, n * 3 * STRIDE);
    gl.uniform3f(uCam, (FOCAL * H) / W, FOCAL, DIST);
    gl.uniform2f(uLight, light[0], light[1]);
    gl.uniform1f(uDark, isDark() ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, n * 3);
    gl.enable(gl.DEPTH_TEST);
  }

  /* ---------- saving ---------- */
  function save(url, type) {
    const a = document.createElement("a");
    a.href = url; a.download = `tessellation--patricio.work.${type}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const paper = () => getComputedStyle(document.documentElement).backgroundColor;
  const ink = () => getComputedStyle(document.body).color;
  function rgb(css) { // canvas understands every colour the page does; SVG editors may not
    const c = document.createElement("canvas").getContext("2d");
    c.fillStyle = css; c.fillRect(0, 0, 1, 1);
    return `rgb(${[...c.getImageData(0, 0, 1, 1).data].slice(0, 3).join(",")})`;
  }
  document.querySelectorAll("[data-save]").forEach((b) => b.addEventListener("click", () => {
    const type = b.dataset.save;
    if (type === "svg") {
      const shapes = pieces.slice(0, count).filter((p) => p.show > 0.5).map((p) => {
        const c = p.color.map((v) => Math.round(255 * v * (p.marked ? 0.28 : 1)));
        const pts = [0, 2, 4].map((q) => `${p.px[q].toFixed(1)},${p.px[q + 1].toFixed(1)}`).join(" ");
        return `<polygon points="${pts}" fill="rgb(${c.join(",")})"/>`;
      }).join("\n");
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">\n<rect width="100%" height="100%" fill="${rgb(paper())}"/>\n<g stroke="#fff" stroke-opacity=".35" stroke-linejoin="round">\n${shapes}\n</g>\n<text x="${W - 16}" y="${H - 16}" text-anchor="end" font-family="sans-serif" font-size="16" fill="${rgb(ink())}">patricio.work</text>\n</svg>`;
      save(URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })), type);
      return;
    }
    const out = document.createElement("canvas"), c = out.getContext("2d"), k = gl.canvas.width / W;
    out.width = gl.canvas.width; out.height = gl.canvas.height;
    c.fillStyle = paper(); c.fillRect(0, 0, out.width, out.height);
    api.frame(0, performance.now(), view); // the drawing buffer is only readable right after a draw
    c.drawImage(gl.canvas, 0, 0);
    c.fillStyle = ink(); c.font = `${16 * k}px sans-serif`; c.textAlign = "right";
    c.fillText("patricio.work", out.width - 16 * k, out.height - 16 * k);
    out.toBlob((blob) => save(URL.createObjectURL(blob), type));
  }));

  return api;
};
