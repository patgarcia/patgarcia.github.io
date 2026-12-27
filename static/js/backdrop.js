/*
  The picture on the face in front also fills the wall behind it: faint, and cut
  into big triangles. It reuses the texture the face already has, so it costs no
  extra download.
*/
window.createBackdrop = (gl, tools) => {
  "use strict";
  const { mix, calm } = tools;
  const VERT = `#version 300 es
  void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); gl_Position = vec4(p, 0., 1.); }`;
  const FRAG = `#version 300 es
  precision highp float;
  uniform sampler2D uImg; uniform vec2 uRes, uLight; uniform vec3 uTint;
  uniform float uRatio, uGlow, uTime, uTall, uDark;
  out vec4 outColor;
  float hash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  void main() {
    vec2 at = gl_FragCoord.xy / uRes, p = (gl_FragCoord.xy - uRes * .5) / uRes.y;
    // a lattice of triangles
    float cells = mix(6.5, 10., uTall);
    vec2 q = p * cells; q = vec2(q.x - q.y * .57735, q.y * 1.1547);
    vec2 id = floor(q), f = q - id; float up = step(1., f.x + f.y);
    float n = hash(vec3(id + 40., up * 7. + 3.)), m = hash(vec3(id + 80., up * 5. + 1.));
    vec3 b = up > .5 ? vec3(1. - f.x, 1. - f.y, f.x + f.y - 1.) : vec3(f.x, f.y, 1. - f.x - f.y);
    float edge = min(b.x, min(b.y, b.z)), px = fwidth(q.x) + fwidth(q.y);
    // each one is a pane at its own angle, so it shows a slightly shifted view
    vec2 uv = p + (vec2(n, m) - .5) * .05 + uLight * .012 * (n - .3);
    float wide = uRes.x / uRes.y;
    uv = uRatio > wide ? uv / vec2(uRatio, 1.) : uv * vec2(1., uRatio) / wide;
    if (uTall > .5) uv = (p + vec2(0., -.24)) * vec2(1. / uRatio, 1.) * 1.7;
    vec3 col = textureLod(uImg, uv * .94 + .5, 1.).rgb;
    col = mix(col, uTint * (.25 + 1.1 * dot(col, vec3(.3, .59, .11))), .28);
    col *= .8 + .4 * m + .12 * sin(uTime * .7 + n * 20.);
    col += (1. - smoothstep(0., px * 1.2, edge)) * .1;
    // panes light up one by one, and stay clear of the words and the menu
    float on = smoothstep(n * .7, n * .7 + .3, uGlow);
    float room = uTall > .5 ? smoothstep(.42, .66, at.y) : smoothstep(.34, .78, at.x + (at.y - .5) * .12);
    room *= 1. - smoothstep(.86, .97, at.y) * .8;
    room *= smoothstep(0., .2, at.y);
    float a = on * room * mix(.3, .36, uDark) * (.7 + .3 * n);
    outColor = vec4(clamp(col, 0., 1.) * a, a);
  }`;
  let prog, U;
  const api = { list: [] };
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
    U = Object.fromEntries(["uRes", "uLight", "uTint", "uRatio", "uGlow", "uTime", "uTall", "uDark"].map((k) => [k, gl.getUniformLocation(prog, k)]));
  };
  // Every holder of a picture keeps its own glow, so one fades as the next arrives.
  api.draw = (holders, front, dt, now, { light, portrait, dark }) => {
    const shown = holders.filter((c) => {
      const aim = c === front && c.ratio ? 1 : 0;
      c.wall = mix(c.wall || 0, aim, 1 - Math.exp(-dt * (aim ? 2.2 : 5)));
      return c.wall > 0.01 && c.ratio;
    });
    if (!shown.length) return;
    gl.useProgram(prog); gl.disable(gl.DEPTH_TEST);
    gl.uniform2f(U.uRes, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.uniform2f(U.uLight, light[0], light[1]);
    gl.uniform1f(U.uTime, calm.matches ? 0 : now / 1000); gl.uniform1f(U.uTall, portrait ? 1 : 0); gl.uniform1f(U.uDark, dark ? 1 : 0);
    shown.forEach((c) => {
      gl.bindTexture(gl.TEXTURE_2D, c.tex);
      gl.uniform3fv(U.uTint, c.tint); gl.uniform1f(U.uRatio, c.ratio); gl.uniform1f(U.uGlow, c.wall);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
    gl.enable(gl.DEPTH_TEST);
  };
  return api;
};
