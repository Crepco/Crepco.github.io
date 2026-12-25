// Bloom, a shallow miniature-photography focus, and a neutral film curve.
import * as THREE from 'three';

const VS = 'in vec3 position; out vec2 v; void main(){ v = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (frag, uniforms) => new THREE.RawShaderMaterial({
  glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: `precision highp float; in vec2 v; out vec4 o;\n${frag}`, uniforms, depthTest: false, depthWrite: false,
});

export function createPost(renderer, { samples = 4, dof = true } = {}) {
  const T = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
  const main = T({ depthBuffer: true, samples });
  main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  const N = 5, down = Array.from({ length: N }, () => T()), up = Array.from({ length: N - 1 }, () => T()), blur = T();
  const tex = () => ({ value: null });

  const mDown = pass(`uniform sampler2D t; uniform vec2 px; uniform float first;
    void main(){ vec3 c = vec3(0.); float w = 0.;
      for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec3 s = min(texture(t, v + vec2(x, y) * px).rgb, vec3(24.));
        float k = (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.); if (first > .5) k /= 1. + max(s.r, max(s.g, s.b)) * .4; c += s * k; w += k; }
      o = vec4(c / w, 1.); }`, { t: tex(), px: { value: new THREE.Vector2() }, first: { value: 0 } });
  const mUp = pass(`uniform sampler2D a, b; uniform vec2 px;
    void main(){ vec3 c = vec3(0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += texture(a, v + vec2(x, y) * px).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.);
      o = vec4(texture(b, v).rgb + c / 16. * .9, 1.); }`, { a: tex(), b: tex(), px: { value: new THREE.Vector2() } });
  const COC = `uniform sampler2D tD; uniform float zn, zf, focus, range, aper;
    float dist(vec2 p){ float z = texture(tD, p).r * 2. - 1.; return 2. * zn * zf / (zf + zn - z * (zf - zn)); }
    float coc(vec2 p){ float d = dist(p); return clamp((abs(d - focus) - range) / max(d, 1.) * aper, 0., 1.); }`;
  const cocU = { tD: { value: main.depthTexture }, zn: { value: 0.1 }, zf: { value: 100 }, focus: { value: 20 }, range: { value: 6 }, aper: { value: 1 } };
  const mBlur = pass(`uniform sampler2D t; uniform vec2 px; ${COC}
    void main(){ float c0 = coc(v); vec3 c = texture(t, v).rgb; float w = 1.;
      float a = fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5) * 6.283;
      for (int i = 1; i < 26; i++) { float r = sqrt(float(i) / 25.); a += 2.39996; vec2 q = v + vec2(cos(a), sin(a)) * r * px * 13. * c0;
        float k = coc(q) >= c0 * .55 ? 1. : .12; c += min(texture(t, q).rgb, vec3(12.)) * k; w += k; }
      o = vec4(c / w, 1.); }`, { t: tex(), px: { value: new THREE.Vector2() }, ...cocU });
  const mOut = pass(`uniform sampler2D t, tB, tG; uniform float time, bloom, vig, expo, useDof; uniform vec2 res; ${COC}
    vec3 film(vec3 x){ // hue-preserving shoulder: keeps the reds red
      float p = max(x.r, max(x.g, x.b)); if (p < .72) return x;
      float q = 1. - .28 * .28 / (p + .28 - .72); x *= q / p; return mix(x, vec3(q), 1. - 1. / (.12 * (p - q) + 1.)); }
    void main(){ vec3 c = texture(t, v).rgb;
      if (useDof > .5) c = mix(c, texture(tB, v).rgb, smoothstep(.04, .28, coc(v)));
      c += texture(tG, v).rgb * bloom; c *= expo;
      vec2 q = v - .5; q.x *= mix(1., res.x / res.y, .35); c *= 1. - vig * smoothstep(.25, .95, length(q));
      c = film(max(c, 0.));
      c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
      float n = fract(sin(dot(gl_FragCoord.xy + fract(time) * 61., vec2(12.9898, 78.233))) * 43758.5453);
      o = vec4(c + (n - .5) * .022, 1.); }`, { t: tex(), tB: tex(), tG: tex(), time: { value: 0 }, bloom: { value: 0.06 }, vig: { value: 0.25 }, expo: { value: 1 }, useDof: { value: dof ? 1 : 0 }, res: { value: new THREE.Vector2(1, 1) }, ...cocU });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false;
  const sc = new THREE.Scene(); sc.add(quad); const cam = new THREE.Camera();
  const run = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(sc, cam); };

  return {
    out: mOut.uniforms, coc: cocU,
    setSize(w, h) {
      main.setSize(w, h); mOut.uniforms.res.value.set(w, h);
      let a = w, b = h;
      down.forEach((t, i) => { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); t.setSize(a, b); if (i < N - 1) up[i].setSize(a, b); if (!i) blur.setSize(a, b); });
    },
    render(scene, camera) {
      renderer.setRenderTarget(main); renderer.render(scene, camera);
      cocU.zn.value = camera.near; cocU.zf.value = camera.far;
      let src = main;
      down.forEach((t, i) => { mDown.uniforms.t.value = src.texture; mDown.uniforms.first.value = i ? 0 : 1; mDown.uniforms.px.value.set(1 / src.width, 1 / src.height); run(mDown, t); src = t; });
      if (dof) { mBlur.uniforms.t.value = down[0].texture; mBlur.uniforms.px.value.set(1 / down[0].width, 1 / down[0].height); run(mBlur, blur); }
      let low = down[N - 1];
      for (let i = N - 2; i >= 0; i--) { mUp.uniforms.a.value = low.texture; mUp.uniforms.b.value = down[i].texture; mUp.uniforms.px.value.set(1 / low.width, 1 / low.height); run(mUp, up[i]); low = up[i]; }
      mOut.uniforms.t.value = main.texture; mOut.uniforms.tB.value = blur.texture; mOut.uniforms.tG.value = low.texture;
      run(mOut, null);
    },
  };
}
