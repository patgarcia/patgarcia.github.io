/*
  The photo in "about": a hexagon, the outline of the stone, cut into small
  triangles. They fall into place in one movement, and burst apart the same way.
*/
window.createPortrait = (gl, tools) => {
  "use strict";
  const { mix, clamp, oklch, calm, src } = tools;
  const N = 33, STRIDE = 11, IN = 1.5, OUT = 0.6; // seconds
  const corner = (k) => [Math.sin((k * Math.PI) / 3), Math.cos((k * Math.PI) / 3)];

  /* ---------- pieces ---------- */
  const pieces = [];
  for (let s = 0; s < 6; s++) {
    const a = corner(s), b = corner(s + 1), at = (i, j) => [(a[0] * i + b[0] * j) / N, (a[1] * i + b[1] * j) / N];
    for (let i = 0; i < N; i++) for (let j = 0; i + j < N; j++) {
      pieces.push([at(i, j), at(i + 1, j), at(i, j + 1)]);
      if (i + j < N - 1) pieces.push([at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]);
    }
  }
  const middles = pieces.map((p) => [(p[0][0] + p[1][0] + p[2][0]) / 3, (p[0][1] + p[1][1] + p[2][1]) / 3]);
  const verts = new Float32Array(pieces.length * 3 * STRIDE);

  // Read the color under every piece.
  function sort(img) {
    const S = 128, c = document.createElement("canvas"); c.width = c.height = S;
    const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0, S, S);
    const px = g.getImageData(0, 0, S, S).data;
    const color = middles.map(([x, y]) => { const o = (Math.min(S - 1, ((0.5 - y / 2) * S) | 0) * S + Math.min(S - 1, ((0.5 + x / 2) * S) | 0)) * 4; return [px[o] / 255, px[o + 1] / 255, px[o + 2] / 255]; });
    pieces.forEach((p, i) => {
      const seed = Math.random();
      p.forEach((v, k) => verts.set([v[0] - middles[i][0], v[1] - middles[i][1], ...middles[i], ...color[i], +(k === 0), +(k === 1), +(k === 2), seed], (i * 3 + k) * STRIDE));
    });
  }

  /* ---------- drawing ---------- */
  const VERT = `#version 300 es
  layout(location=0) in vec2 aOff; layout(location=1) in vec2 aHome;
  layout(location=2) in vec3 aColor; layout(location=3) in vec3 aBary; layout(location=4) in float aSeed;
  uniform vec3 uCam, uAt; uniform vec2 uTilt; uniform float uSize, uGone; uniform vec3 uRings[6];
  out vec3 vBary, vColor; out vec2 vUv, vHome; out float vLand, vLight, vShow, vSeed;
  float h(float n) { return fract(sin(n * 127.1 + aSeed * 311.7) * 43758.5453); }
  vec3 spin(vec3 v, vec3 k, float a) { return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1. - cos(a)); }
  void main() {
    // One path for both ways: out when the photo leaves, back in when it returns.
    // The square makes every piece slow down as it arrives.
    float g = clamp(uGone * 1.35 - aSeed * .35, 0., 1.); g *= g;
    float turn = 6.283 * h(1.);
    vec3 far = vec3(cos(turn), sin(turn), h(2.) * 2. - .6) * (1.5 + 1.6 * h(3.));
    vec3 p = vec3(aHome, 0.) + far * g * (.5 + h(7.));
    float wave = 0.;
    for (int i = 0; i < 6; i++) { float d = distance(aHome, uRings[i].xy) - uRings[i].z * 1.1; wave += exp(-d * d * 90.) * exp(-uRings[i].z * 2.6); }
    wave *= 1. - g; p.z += wave * .09;
    vec3 axis = normalize(vec3(h(8.) - .5, h(9.) - .5, .3 * h(10.) + .01));
    vec3 o = spin(vec3(aOff, 0.), axis, g * (4. + 5. * h(11.)) + wave * .2);
    vec3 n = spin(vec3(0., 0., 1.), axis, g * (4. + 5. * h(11.)) + wave * .2);
    vec3 v = p + o;
    v = vec3(v.x * cos(uTilt.x) + v.z * sin(uTilt.x), v.y, v.z * cos(uTilt.x) - v.x * sin(uTilt.x));
    v = vec3(v.x, v.y * cos(uTilt.y) - v.z * sin(uTilt.y), v.z * cos(uTilt.y) + v.y * sin(uTilt.y));
    v = v * uSize + uAt;
    vBary = aBary; vColor = aColor; vUv = (aHome + aOff) * vec2(.5, .5) + .5; vHome = aHome + aOff; vLand = 1. - g; vSeed = aSeed;
    vLight = abs(n.z) * .55 + .45 + wave * .22; vShow = 1. - smoothstep(.45, 1., uGone);
    float w = max(uCam.z - v.z, .05);
    gl_Position = vec4(v.x * uCam.x, v.y * uCam.y, (w - uCam.z) * .2 * w, w);
  }`;
  const FRAG = `#version 300 es
  precision highp float;
  in vec3 vBary, vColor; in vec2 vUv, vHome; in float vLand, vLight, vShow, vSeed;
  uniform sampler2D uImg; uniform vec3 uTint; uniform vec2 uLight;
  out vec4 outColor;
  void main() {
    vec3 glass = mix(vColor, uTint * (.55 + .9 * dot(vColor, vec3(.3, .59, .11))), .1) * 1.2;
    vec3 col = mix(glass, texture(uImg, vUv).rgb, smoothstep(.55, 1., vLand));
    float edge = min(vBary.x, min(vBary.y, vBary.z)), px = fwidth(edge);
    float seam = 1. - smoothstep(px * .4, px * 1.5, edge);
    // each piece is cut a little differently, so it catches the light alone
    float glint = pow(max(0., 1. - abs(fract(vSeed * 7.3 + dot(uLight, vec2(.21, .17))) - .5) * 9.), 2.);
    float rough = smoothstep(.35, .95, length(vHome));
    col = col * vLight + glint * mix(.015, .13, rough) + seam * mix(.3, .012 + .1 * rough, vLand);
    // the same pale rim as the stone
    vec2 q = abs(vHome); float hex = max(q.x, q.x * .5 + q.y * .8660254) / .8660254, hp = fwidth(hex);
    col = mix(col, mix(uTint, vec3(1.), .65), smoothstep(.988 - hp, .988, hex) * vLand);
    outColor = vec4(clamp(col, 0., 1.) * vShow, vShow);
  }`;
  let prog, U, buffer, tex, img = null, ready = false;
  const api = { hue: 232, size: 0 };
  function fill() {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    ready = true;
  }
  api.setup = () => {
    const make = (type, text) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, text); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    prog = gl.createProgram();
    gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    U = Object.fromEntries(["uCam", "uAt", "uTilt", "uSize", "uGone", "uRings", "uTint", "uLight"].map((k) => [k, gl.getUniformLocation(prog, k)]));
    buffer = gl.createBuffer(); tex = gl.createTexture(); ready = false;
    if (img) fill();
  };

  /* ---------- every frame ---------- */
  let gone = 1, at = [0, 0, 0], tilt = [0, 0], last = null, next = 0;
  const rings = new Float32Array(18).fill(9);
  // on: the photo has the stage. x, y: the pointer, from -1 to 1 across the picture.
  api.update = (dt, now, s) => {
    if (s.near && !img && !api.asked) { api.asked = true; const i = new Image(); i.onload = () => { img = i; sort(i); fill(); }; i.src = src; }
    const aim = s.on && ready ? 0 : 1;
    gone = calm.matches ? aim : aim ? Math.min(1, gone + dt / OUT) : Math.max(0, gone - dt / IN);
    if (s.on) { at = [s.x, s.y, 0]; api.size = s.size; }
    const ease = 1 - Math.exp(-dt * 4);
    tilt = [mix(tilt[0], calm.matches ? 0 : s.light[0] * 0.13 + Math.sin(now / 2300) * 0.04, ease), mix(tilt[1], calm.matches ? 0 : -(s.light[1] - 0.7) * 0.1, ease)];
    for (let i = 0; i < 6; i++) rings[i * 3 + 2] += dt;
    const p = s.on && s.pointer.in && !calm.matches ? [(s.pointer.x - at[0]) / api.size, (s.pointer.y - at[1]) / api.size] : null;
    if (p && Math.hypot(...p) < 1 && (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.16)) { rings.set([p[0], p[1], 0], next * 3); next = (next + 1) % 6; last = p; }
    if (!p) last = null;
  };
  api.draw = (cam, light) => {
    if (!ready || gone >= 1) return;
    gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    [2, 2, 3, 3, 1].reduce((off, n, loc) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, STRIDE * 4, off * 4); return off + n; }, 0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform3f(U.uCam, ...cam); gl.uniform3f(U.uAt, ...at); gl.uniform2f(U.uTilt, ...tilt); gl.uniform1f(U.uSize, api.size);
    gl.uniform1f(U.uGone, gone); gl.uniform3fv(U.uRings, rings); gl.uniform3f(U.uTint, ...oklch(0.68, 0.19, api.hue)); gl.uniform2f(U.uLight, light[0], light[1]);
    gl.drawArrays(gl.TRIANGLES, 0, pieces.length * 3);
    [3, 4].forEach((l) => gl.disableVertexAttribArray(l));
    gl.clear(gl.DEPTH_BUFFER_BIT); // the small stone always sits in front
  };
  return api;
};
