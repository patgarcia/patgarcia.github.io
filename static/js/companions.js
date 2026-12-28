/*
  The newest projects: three small solids that circle the stone, with moving
  pictures on their faces. An octahedron, a cube and a dodecahedron, so that
  with the icosahedron at the centre each project has a shape of its own.
*/
window.createCompanions = (gl, tools) => {
  "use strict";
  const { mix, add, sub, mul, dot, cross, unit, middle, qAxis, qMul, qUnit, qRot, qSlerp, qFromFrame, FOCAL, DIST, isDark, calm, oklch } = tools;
  const TAU = Math.PI * 2;

  /* ---------- shapes ---------- */
  // Faces from bare corners: every plane that has all other corners behind it.
  function solid(points) {
    const P = points.map(unit), faces = [];
    for (let a = 0; a < P.length; a++) for (let b = a + 1; b < P.length; b++) for (let c = b + 1; c < P.length; c++) {
      let n = unit(cross(sub(P[b], P[a]), sub(P[c], P[a])));
      if (dot(n, P[a]) < 0) n = mul(n, -1);
      const d = dot(n, P[a]);
      if (P.some((p) => dot(n, p) > d + 1e-5) || faces.some((f) => dot(f.n, n) > 0.9999)) continue;
      const on = P.filter((p) => Math.abs(dot(n, p) - d) < 1e-5);
      const m = mul(on.reduce(add), 1 / on.length), x = unit(sub(on[0], m)), y = cross(n, x);
      const turn = (p) => Math.atan2(dot(sub(p, m), y), dot(sub(p, m), x));
      faces.push({ n, m, corners: on.sort((p, q) => turn(p) - turn(q)) });
    }
    return faces;
  }
  const signs = (list) => list.flatMap((p) => { let out = [[...p]]; p.forEach((v, i) => { if (v) out = out.flatMap((q) => { const r = [...q]; r[i] = -v; return [q, r]; }); }); return out; });
  const G = (1 + Math.sqrt(5)) / 2;
  const SHAPES = {
    octahedron: { scale: 1, faces: solid(signs([[1, 0, 0], [0, 1, 0], [0, 0, 1]])), up: "down" },
    cube: { scale: 1.16, faces: solid(signs([[1, 1, 1]])), up: "edge" },
    dodecahedron: { scale: 0.88, faces: solid(signs([[1, 1, 1], [0, 1 / G, G], [1 / G, G, 0], [G, 0, 1 / G]])), up: "point" },
  };

  /* ---------- the three of them ---------- */
  const list = [...document.querySelectorAll(".latest")].map((el, i) => {
    const shape = SHAPES[el.dataset.solid], verts = [];
    let first = null;
    shape.faces.forEach((f, fi) => {
      // which way is up for the picture on this face
      const c0 = f.corners[0], c1 = f.corners[1];
      const y = unit(shape.up === "edge" ? sub(mul(add(c0, c1), 0.5), f.m) : mul(sub(c0, f.m), shape.up === "down" ? -1 : 1));
      const x = cross(y, f.n);
      const flat = f.corners.map((p) => [dot(sub(p, f.m), x), dot(sub(p, f.m), y)]);
      const lo = [Math.min(...flat.map((p) => p[0])), Math.min(...flat.map((p) => p[1]))], hi = [Math.max(...flat.map((p) => p[0])), Math.max(...flat.map((p) => p[1]))];
      const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2], w = hi[0] - lo[0], h = hi[1] - lo[1];
      // cover the face with a 16:9 picture
      const tall = Math.max(h, (w * 9) / 16), uv = (p) => [0.5 + (p[0] - mid[0]) / (tall * (16 / 9)), 0.5 + (p[1] - mid[1]) / tall];
      if (!fi) first = qFromFrame(x, y, f.n);
      f.corners.forEach((p, k) => {
        const k2 = (k + 1) % f.corners.length;
        [[f.m, uv([0, 0]), 0], [p, uv(flat[k]), 1], [f.corners[k2], uv(flat[k2]), 1]].forEach(([v, t, e]) => verts.push(...v, ...f.n, ...t, e));
      });
    });
    return {
      el, i, id: el.id, hue: Number(el.dataset.hue), shift: Number(el.dataset.shift || 0), name: el.querySelector("h3").textContent,
      tag: document.querySelector(`.moon[href="#${el.id}"]`), front: first, scale: shape.scale, verts: new Float32Array(verts), count: verts.length / 9,
      q: qUnit([Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5, 1]), p: [0, 0, 0], size: 0, video: null, stamp: -1, ready: false,
    };
  });

  /* ---------- drawing ---------- */
  const VERT = `#version 300 es
  layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec2 aUv; layout(location=3) in float aEdge;
  uniform vec3 uCam, uPos; uniform vec4 uQ; uniform float uSize;
  out vec3 vPos, vN; out vec2 vUv; out float vEdge;
  vec3 turn(vec3 v) { vec3 t = 2. * cross(uQ.xyz, v); return v + uQ.w * t + cross(uQ.xyz, t); }
  void main() {
    vPos = turn(aPos) * uSize + uPos; vN = turn(aN); vUv = aUv; vEdge = aEdge;
    float w = max(uCam.z - vPos.z, .05);
    gl_Position = vec4(vPos.x * uCam.x, vPos.y * uCam.y, (w - uCam.z) * .2 * w, w);
  }`;
  const FRAG = `#version 300 es
  precision highp float;
  in vec3 vPos, vN; in vec2 vUv; in float vEdge;
  uniform vec3 uCam, uTint; uniform vec2 uLight; uniform float uShift, uFocus, uReady; uniform sampler2D uImg;
  out vec4 outColor;
  void main() {
    vec3 N = normalize(vN), view = normalize(vec3(0., 0., uCam.z) - vPos);
    if (dot(N, view) < 0.) discard;
    float px = fwidth(vEdge), rim = smoothstep(.955 - px, .955, vEdge);
    float facing = clamp(dot(N, view), 0., 1.);
    vec3 img = texture(uImg, vUv + vec2(uShift, 0.)).rgb;
    vec3 glass = uTint * (.6 + .5 * dot(N, normalize(vec3(uLight, 1.4))));
    vec3 col = mix(glass, img, uReady * mix(smoothstep(.1, .75, facing), 1., uFocus * smoothstep(.6, .8, facing)));
    vec3 r = reflect(-view, N);
    float soft = smoothstep(.45, .6, r.y) * smoothstep(.75, .5, abs(r.x + .15));
    col += soft * .22 + pow(1. - facing, 3.) * .35;
    col = mix(col, mix(uTint, vec3(1.), .6), rim * .85);
    outColor = vec4(clamp(col, 0., 1.), 1.);
  }`;
  let prog, U;
  const api = { list, hue: null };

  function texture(c, source) {
    gl.bindTexture(gl.TEXTURE_2D, c.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
    c.ready = true; c.ratio = (source.videoWidth || source.naturalWidth) / (source.videoHeight || source.naturalHeight); c.tint = oklch(0.68, 0.2, c.hue);
  }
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
    U = Object.fromEntries(["uCam", "uPos", "uQ", "uSize", "uTint", "uLight", "uShift", "uFocus", "uReady"].map((k) => [k, gl.getUniformLocation(prog, k)]));
    list.forEach((c) => {
      c.buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, c.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, c.verts, gl.STATIC_DRAW);
      c.tex = gl.createTexture(); c.ready = false; c.stamp = -1;
      gl.bindTexture(gl.TEXTURE_2D, c.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([90, 90, 90]));
      [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
      const still = new Image();
      still.onload = () => { if (c.stamp < 0) texture(c, still); };
      still.src = c.el.dataset.still;
    });
  };
  // Loops start loading once the page itself is ready, and only play while seen.
  function roll(c, on) {
    if (calm.matches || document.readyState !== "complete") on = false;
    if (on && !c.video) {
      const v = c.video = document.createElement("video");
      v.muted = v.loop = v.playsInline = true; v.preload = "auto"; v.src = c.el.dataset.loop;
    }
    if (!c.video) return;
    if (on && c.video.paused) c.video.play().catch(() => {});
    if (!on && !c.video.paused) c.video.pause();
    if (on && c.video.readyState >= 2 && c.video.currentTime !== c.stamp) { c.stamp = c.video.currentTime; texture(c, c.video); }
  }

  /* ---------- every frame ---------- */
  let round = 0.5;
  api.hold = false;
  api.over = -1; // the one under the pointer: it waits, and shows its name
  api.update = (dt, now, s) => {
    const ease = (r) => 1 - Math.exp(-dt * r);
    const { W, H, viewW, viewH, stage, focused, anchor, size, portrait, light } = s;
    if (!api.hold && api.over < 0 && !calm.matches) round += dt * 0.2;
    list.forEach((c, i) => {
      const a = round + (i * TAU) / list.length, star = c.i === focused;
      let to, big;
      if (star) { to = [anchor[0], anchor[1], 0]; big = size * c.scale; }
      else if (stage === "orbit") {
        const own = s.main * (portrait ? 0.42 : 0.29) * c.scale;
        const rx = Math.min(portrait ? viewW * 0.36 : Math.min(viewW * 0.218, 1.3), viewW * 0.47 - Math.abs(anchor[0]) - own);
        to = [anchor[0] + Math.cos(a) * rx, anchor[1] - Math.sin(a) * (portrait ? 0.62 : 0.42) * s.main + (portrait ? s.main * 0.12 : -0.04), Math.sin(a) * rx * 1.05];
        big = own;
      } else { to = [c.p[0], c.p[1], 0]; big = 0; }
      const rate = ease(c.size < 0.02 ? 60 : focused >= 0 ? 5 : 7);
      c.p = c.p.map((v, k) => mix(v, to[k], rate));
      c.size = mix(c.size, big, ease(5));
      c.focus = mix(c.focus || 0, star ? 1 : 0, ease(5));
      if (star) {
        const sway = calm.matches ? 0 : Math.sin(now / 1900) * 0.13;
        const lean = qMul(qAxis([0, 1, 0], -0.2 + sway + light[0] * 0.18), qAxis([1, 0, 0], 0.12 - light[1] * 0.1));
        c.q = qSlerp(c.q, qUnit(qMul(lean, c.front)), ease(4.5));
      } else if (stage === "orbit") {
        // show a picture most of the time: turn slowly about the front face
        const idle = calm.matches ? 0 : now / 2600 + i * 2;
        c.q = qSlerp(c.q, qUnit(qMul(qMul(qAxis([0, 1, 0], Math.sin(idle) * 0.65), qAxis([1, 0, 0], Math.cos(idle * 0.7) * 0.3)), c.front)), ease(3));
      }
      const seen = c.size > 0.02;
      roll(c, seen && (star || stage === "orbit") && !s.hidden);
      // its name follows it round
      const w = DIST - c.p[2], unitPx = (H / viewH) * (DIST / w);
      c.x = W / 2 + c.p[0] * unitPx; c.y = H / 2 - c.p[1] * unitPx; c.r = c.size * unitPx;
      if (c.tag) {
        const shown = stage === "orbit" && seen && !s.hidden;
        c.tag.style.visibility = shown ? "visible" : "hidden";
        if (shown) {
          const half = c.tag.offsetWidth / 2;
          const x = Math.min(W - half - 8, Math.max(half + 8, c.x));
          c.tag.style.transform = `translate(${(x - half).toFixed(1)}px, ${(c.y + c.r * 0.92).toFixed(1)}px)`;
          // no floating name while its stone is hidden behind the big one
          const behind = c.p[2] < 0 && Math.hypot(c.p[0] - anchor[0], c.p[1] - anchor[1]) < s.main * 0.8;
          c.tag.classList.toggle("behind", behind);
          c.tag.classList.toggle("on", api.over === c.i);
          c.tag.style.zIndex = c.p[2] > 0 ? 2 : 1;
        }
      }
    });
  };
  // A companion under the pointer, unless the stone is in front of it.
  api.pick = (x, y, stoneHit) => {
    const hit = list.filter((c) => c.size > 0.02 && Math.hypot(c.x - x, c.y - y) < c.r * 0.92 && (!stoneHit || c.p[2] > 0)).sort((a, b) => b.p[2] - a.p[2])[0];
    return hit ? hit.i : -1;
  };
  api.draw = (cam, light) => {
    if (!list.some((c) => c.size > 0.02)) return;
    gl.useProgram(prog);
    gl.uniform3f(U.uCam, ...cam); gl.uniform2f(U.uLight, light[0], light[1]);
    list.forEach((c) => {
      if (c.size <= 0.02) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, c.buffer);
      [[0, 3, 0], [1, 3, 12], [2, 2, 24], [3, 1, 32]].forEach(([loc, n, off]) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 36, off); });
      gl.bindTexture(gl.TEXTURE_2D, c.tex);
      gl.uniform3f(U.uPos, ...c.p); gl.uniform4f(U.uQ, ...c.q); gl.uniform1f(U.uSize, c.size);
      gl.uniform3f(U.uTint, ...oklch(0.68, 0.2, c.hue)); gl.uniform1f(U.uShift, c.shift);
      gl.uniform1f(U.uFocus, c.focus || 0); gl.uniform1f(U.uReady, c.ready ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, c.count);
    });
  };

  /* ---------- the full video ---------- */
  const theater = document.querySelector("#theater"), screen = theater.querySelector("video"), player = theater.querySelector("iframe");
  document.querySelectorAll("[data-watch]").forEach((b) => b.addEventListener("click", () => {
    const from = b.closest(".latest, .project");
    theater.querySelector("h2").textContent = from.querySelector("h3").textContent;
    theater.querySelector("p").textContent = b.dataset.note;
    const [host, id] = b.dataset.watch.split(":"), embed = { youtube: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`, wistia: `https://fast.wistia.net/embed/iframe/${id}?autoPlay=true&playerColor=6b4bd6` }[host];
    screen.hidden = !!embed; player.hidden = !embed;
    theater.showModal();
    if (embed) player.src = embed;
    else { screen.poster = from.dataset.still || from.dataset.facet; screen.src = b.dataset.watch; screen.play().catch(() => {}); }
  }));
  theater.addEventListener("close", () => { screen.pause(); screen.removeAttribute("src"); screen.load(); player.removeAttribute("src"); });
  theater.addEventListener("click", (e) => { if (e.target === theater) theater.close(); });
  theater.querySelector("button").addEventListener("click", () => theater.close());
  document.querySelectorAll(".moon").forEach((m) => ["pointerenter", "pointerleave", "focus", "blur"].forEach((t) => m.addEventListener(t, () => { api.hold = t === "pointerenter" || t === "focus"; })));
  return api;
};
