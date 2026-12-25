// The labyrinth: ~68k columns. Heights live in a texture that a small shader
// rewrites every frame, so walls can sink for the clew, bow out of the camera's
// way, ripple under the pointer, or become a brainwave.
import * as THREE from 'three';
import { path, GRID, CORRIDOR, NODES, EDGES, INFERRED, DART_C, PAD_C, FLOW_ZONE, TOWERS, TOWER_Y, ODD } from './layout.js';
import { weather } from './glsl.js';

const { w: W, h: H, x0, z0 } = GRID;
export const MAX_LIGHTS = 12;
export const FLOW_W = 96, FLOW_H = 64;

function hash(a, b) {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), s = (t) => t * t * (3 - 2 * t);
  const u = s(x - i), v = s(y - j);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}
function segDist(px, pz, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = Math.min(1, Math.max(0, ((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(px - a.x - dx * t, pz - a.z - dz * t);
}

function bake() {
  const A = new Float32Array(W * H * 4), B = new Float32Array(W * H * 4);
  const D = new Float32Array(W * H).fill(1e9), Smin = new Float32Array(W * H).fill(1e9), Snear = new Float32Array(W * H);
  // splat the path into nearby cells; reach is far enough to cover the slab
  const reach = 46;
  for (let i = 0; i < path.n; i += 3) {
    const px = path.xz[i * 2], pz = path.xz[i * 2 + 1], s = i * path.step;
    const cx = Math.floor(px - x0), cz = Math.floor(pz - z0);
    const j0 = Math.max(0, cz - reach), j1 = Math.min(H - 1, cz + reach);
    const i0 = Math.max(0, cx - reach), i1 = Math.min(W - 1, cx + reach);
    for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
      const dx = k + 0.5 + x0 - px, dz = j + 0.5 + z0 - pz, d2 = dx * dx + dz * dz, c = j * W + k;
      if (d2 < D[c]) { D[c] = d2; Snear[c] = s; }
      if (d2 < 20 && s < Smin[c]) Smin[c] = s;
    }
  }
  const nodes = Object.values(NODES);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const c = j * W + i, x = i + 0.5 + x0, z = j + 0.5 + z0;
    const d = Math.min(Math.sqrt(D[c]), 60), r = hash(i, j);
    const s = d < 4.4 ? Smin[c] : Snear[c];
    const border = Math.min(i, j, W - 1 - i, H - 1 - j);
    const edge = Math.min(1, Math.max(0, (border - 3 - noise(x * 0.11, z * 0.11) * 16) / 7));

    // walls follow the word like the ridges of a fingerprint
    const t = (d - CORRIDOR) / 5, k = Math.floor(t), f = t - k;
    let wall = f < 0.52 ? 1 : 0;
    const along = Math.floor(Snear[c] / 8 + k * 0.37);
    if (wall && k > 0 && hash(along, k * 7 + 3) < 0.2) wall = 0;              // doorways
    if (!wall && k >= 0 && hash(along * 3 + 1, k + 91) < 0.17 && (Snear[c] / 8 + k * 0.37) % 1 < 0.28) wall = 1; // dead ends
    const big = noise(x * 0.045 + 9, z * 0.045);
    const lift = 4.2 + Math.min(k, 4) * 0.75 + big * 4.5;
    let h = wall ? Math.round(lift * 2) / 2 + r * 0.16 : 0.25 + Math.round(big * 3) * 0.3 + r * 0.14;
    if (hash(i * 5 + 1, j * 3) < 0.012 && wall) h += 1.2 + r * 1.5;           // the odd chimney
    h *= edge; h += (1 - edge) * r * 0.1;

    let channel = 0, fixed = 0, flow = 0;
    // Ariadne: a district of its own, streets cut wherever an edge exists
    let nd = 1e9; for (const n of nodes) nd = Math.min(nd, Math.hypot(x - n.x, z - n.z));
    let ed = 1e9; for (const [a, b] of EDGES) ed = Math.min(ed, segDist(x, z, NODES[a], NODES[b]));
    const inf = segDist(x, z, NODES[INFERRED[0]], NODES[INFERRED[1]]);
    const district = Math.max(0, 1 - Math.max(0, Math.max(28 - x, x - 107, -98 - z, z + 46) / 6));
    if (district > 0 && d > CORRIDOR + 4) {
      const hh = 0.9 + big * 0.7 + (hash(i >> 1, j >> 1) > 0.55 ? 0.7 : 0) + r * 0.12;
      h = h * (1 - district) + hh * district;
      if (inf < 1.5) { channel = 0.5; h = 4.6 + r * 0.2; }
      if (ed < 1.5) { channel = 1; h = 0.12 + r * 0.05; }
      if (nd < 3.6) { channel = 1; h = 0.12 + r * 0.05; }
    }
    // DART's arena, and the launch pad
    for (const [C, R] of [[DART_C, 11.6], [PAD_C, 11.6]]) {
      const q = Math.hypot(x - C.x, z - C.z);
      if (q < R && d > CORRIDOR + 0.2) { fixed = 1; h = q < 2.6 ? 1.1 : q < 10.2 ? 0.35 : 1.4; h += r * 0.03; }
      else if (q < 17 && d > CORRIDOR) h = Math.min(h, 2.2 + r * 0.2);
    }
    for (const T of TOWERS) {
      const q = Math.hypot(x - T.x, z - T.z);
      if (q < 1.8) { fixed = 1; h = TOWER_Y; } else if (q < 4.2) h = Math.min(h, 3 + r);
    }
    const F = FLOW_ZONE;
    if (d > CORRIDOR + 2) flow = Math.max(0, Math.min(1, Math.min(x - F.x0, F.x1 - x, F.z1 - z, z - F.z0) / 4));

    A.set([d, s, r, h], c * 4);
    B.set([channel, fixed, flow, Math.abs(x - ODD.x) < 0.6 && Math.abs(z - ODD.z) < 0.6 ? 1 : 0], c * 4);
  }
  const tex = (data) => {
    const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
  };
  return { tA: tex(A), tB: tex(B) };
}

const SIM = /* glsl */`
precision highp float;
uniform sampler2D tA, tB, tFlow;
uniform float uTime, uHead, uFlow, uInfer, uAll, uShake;
uniform vec3 uCam, uTgt, uPtr, uFocus;
uniform vec4 uShock[6];
uniform vec2 uCap;
out vec4 o;
float spring(float k){ k = clamp(k, 0., 1.); return 1. - exp(-5.5 * k) * cos(k * 9.) * (1. - k); }
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 a = texelFetch(tA, c, 0), b = texelFetch(tB, c, 0);
  vec2 p = vec2(c) + .5 + vec2(${x0.toFixed(1)}, ${z0.toFixed(1)});
  float d = a.r, s = a.g, r = a.b, h = a.a, tint = 0.;
  bool path = d < ${CORRIDOR.toFixed(1)};

  // the labyrinth assembles itself around wherever the story is
  float rise = max(uAll, spring((108. - distance(p, uFocus.xz) + r * 22.) / 46.));
  h = b.g > .5 ? h : mix(.2 + r * .5, h, rise);

  if (path) {                       // corridor: shut, until the thread needs it
    float k = (uHead + 30. - s - r * 9.) / 12.;
    float shut = 5.4 + r * .5;
    h = mix(shut * rise, r * .05, max(spring(k), step(s, 44.)));
  }
  if (b.r > .25 && b.r < .75) h = mix(h, .12 + r * .05, spring(uInfer * 1.6 - r * .5));

  if (b.b > 0. && uFlow > 0.) {     // FlowState: ridgelines of an EEG
    vec2 uv = vec2((p.x - ${FLOW_ZONE.x0.toFixed(1)}) / ${(FLOW_ZONE.x1 - FLOW_ZONE.x0).toFixed(1)}, (${FLOW_ZONE.z1.toFixed(1)} - p.y) / ${(FLOW_ZONE.z1 - FLOW_ZONE.z0).toFixed(1)});
    float row = floor(uv.y * 11.), inRow = fract(uv.y * 11.);  // a thin crest, then open floor
    float e = texture(tFlow, vec2(uv.x, (row + .5) / ${FLOW_H.toFixed(1)})).r;
    float env = exp(-pow((uv.x - .5) * 2.7, 2.));
    float ridge = inRow < .34 ? 1. : 0.;
    float wave = .1 + ridge * (.9 + env * (1.2 + max(e, 0.) * 14.));
    float m = b.b * uFlow;
    h = mix(h, wave, m); tint = m * ridge * (.12 + clamp(e * env * 1.4, 0., 1.));
  }

  float soft = b.g > .5 ? 0. : smoothstep(.0, 1.2, h) * (path ? 0. : 1.);
  for (int i = 0; i < 6; i++) {
    float q = distance(p, uShock[i].xy), R = uShock[i].z * 30.;
    h += soft * uShock[i].w * exp(-uShock[i].z * 1.3) * exp(-(q - R) * (q - R) / 9.);
  }
  float q = distance(p, uPtr.xy);
  h += soft * uPtr.z * (1.5 * exp(-(q - 6.) * (q - 6.) / 7.) - min(h - .4, 2.6) * exp(-q * q / 10.));
  h += soft * uShake * sin(uTime * 40. + r * 40.) * .16;

  // anything standing between the camera and its subject takes a bow
  vec2 ab = uTgt.xz - uCam.xz; float L = max(dot(ab, ab), .01);
  float t = clamp(dot(p - uCam.xz, ab) / L, 0., 1.);
  float pd = distance(p, uCam.xz + ab * t);
  float ray = mix(uCam.y, uTgt.y, t) - mix(2.2, .9, t);
  float wide = mix(uCap.x, uCap.y, t);
  float amt = 1. - smoothstep(wide, wide + 5., pd);
  h = mix(h, min(h, max(ray, .3)), b.g > .5 ? 0. : amt);

  o = vec4(max(h, 0.), tint, rise, 1.);
}`;

export function createField(renderer, { hq = true } = {}) {
  const { tA, tB } = bake();
  const flowData = new Float32Array(FLOW_W * FLOW_H);
  const tFlow = new THREE.DataTexture(flowData, FLOW_W, FLOW_H, THREE.RedFormat, THREE.FloatType);
  tFlow.minFilter = tFlow.magFilter = THREE.NearestFilter; tFlow.needsUpdate = true;

  const sim = {
    tA: { value: tA }, tB: { value: tB }, tFlow: { value: tFlow },
    uTime: { value: 0 }, uHead: { value: 0 }, uFlow: { value: 0 }, uInfer: { value: 0 }, uAll: { value: 0 }, uShake: { value: 0 },
    uCam: { value: new THREE.Vector3() }, uTgt: { value: new THREE.Vector3() }, uFocus: { value: new THREE.Vector3() },
    uPtr: { value: new THREE.Vector3(0, 0, 0) }, uCap: { value: new THREE.Vector2(3, 5) },
    uShock: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 99, 0)) },
  };
  const rt = new THREE.WebGLRenderTarget(W, H, {
    type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: sim, depthTest: false, depthWrite: false,
    vertexShader: 'in vec3 position; void main(){ gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: SIM,
  }));
  quad.frustumCulled = false;
  const simScene = new THREE.Scene(); simScene.add(quad);
  const simCam = new THREE.Camera();

  const u = {
    tH: { value: rt.texture }, tA: { value: tA }, tB: { value: tB },
    uAlbedo: { value: new THREE.Color('#fff') }, uFloor: { value: new THREE.Color('#fff') },
    uGlow: { value: 0.3 }, uHeadS: { value: 0 }, uInk: { value: 0 },
    uTint: { value: new THREE.Color('#ffffff') },
    uL: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector4()) },
    uLC: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Color(0, 0, 0)) },
  };
  const VH = /* glsl */`
    attribute vec2 aCell; uniform sampler2D tH; varying vec3 vLoc; varying vec2 vCell; varying float vTop;`;
  const VB = /* glsl */`
    vec4 hh = texelFetch(tH, ivec2(aCell), 0);
    transformed.y = mix(-3., hh.r, position.y);
    transformed.xz = position.xz * .985 + aCell + .5 + vec2(${x0.toFixed(1)}, ${z0.toFixed(1)});
    vLoc = position; vCell = aCell; vTop = hh.r;`;

  const mat = weather(new THREE.MeshLambertMaterial({ color: '#ffffff' }), {
    uniforms: u, vertexHead: VH, vertex: VB,
    head: /* glsl */`
      uniform sampler2D tH, tA, tB; uniform vec3 uAlbedo, uFloor, uTint; uniform float uGlow, uHeadS, uInk;
      uniform vec4 uL[${MAX_LIGHTS}]; uniform vec3 uLC[${MAX_LIGHTS}];
      varying vec3 vLoc; varying vec2 vCell; varying float vTop;
      float H(vec2 p){ return texelFetch(tH, ivec2(clamp(p, vec2(0.), vec2(${W - 1}., ${H - 1}.))), 0).r; }
      float open(float rise, float run){ return 1. - rise / sqrt(rise * rise + run * run); }
      vec3 gN; float gAO; vec4 gA; vec4 gB;
      float skyAO(vec3 n){
        vec2 q = vWP.xz - vec2(${x0.toFixed(1)}, ${z0.toFixed(1)});
        float y = vWP.y, sum = 0.;
        if (n.y > .5) {
          for (int i = 0; i < 8; i++) {
            float an = float(i) * .7854 + .39; vec2 dr = vec2(cos(an), sin(an));
            float e = open(max(H(q + dr * 1.05) - y, 0.), .75);
            ${hq ? 'e = min(e, open(max(H(q + dr * 2.6) - y, 0.), 2.3)); e = min(e, open(max(H(q + dr * 5.) - y, 0.), 4.8));' : ''}
            sum += e;
          }
          return sum / 8.;
        }
        vec2 nn = n.xz, tt = vec2(-nn.y, nn.x); q += nn * .1;
        for (int i = -1; i <= 1; i++) {
          vec2 dr = normalize(nn + tt * float(i) * .9);
          float e = open(max(H(q + dr * .9) - y, 0.), .7);
          e = min(e, open(max(H(q + dr * 2.4) - y, 0.), 2.1));
          ${hq ? 'e = min(e, open(max(H(q + dr * 4.6) - y, 0.), 4.4));' : ''}
          sum += e;
        }
        float ground = H(q + nn * .6);
        return (sum / 3.) * mix(.5, 1., smoothstep(0., 1.6, y - ground)) * .85;
      }`,
    normal: /* glsl */`
      gN = normalize(vNormal * mat3(viewMatrix));
      gA = texelFetch(tA, ivec2(vCell), 0); gB = texelFetch(tB, ivec2(vCell), 0);
      { // a machined edge: bend the normal in the last few centimetres of each block
        float near = 1. - smoothstep(20., 70., distance(vWP, cameraPosition));
        vec3 bend = vec3(0.); float e = .055;
        vec2 l = vLoc.xz;
        if (gN.y > .5) bend.xz = smoothstep(vec2(.5 - e), vec2(.5), abs(l)) * sign(l);
        else bend.y = smoothstep(e * 1.2, 0., vTop - vWP.y);
        gN = normalize(gN + bend * near * .9);
        normal = normalize((viewMatrix * vec4(gN, 0.)).xyz);
      }
      gAO = skyAO(abs(gN.y) > .7 ? vec3(0., 1., 0.) : normalize(vNormal * mat3(viewMatrix)));`,
    color: /* glsl */`
      { vec4 a_ = texelFetch(tA, ivec2(vCell), 0);
        vec3 base = mix(uFloor, uAlbedo, smoothstep(.2, 2., vTop));
        diffuseColor.rgb = base * (.93 + .1 * a_.b);
        if (a_.r < ${CORRIDOR.toFixed(1)} && vWP.y > -.5) {
          float k = smoothstep(0., 14., uInk - a_.g);
          diffuseColor.rgb = mix(diffuseColor.rgb, uThread * .82, k);
        }
        float odd = texelFetch(tB, ivec2(vCell), 0).a;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.02, .75, .55), odd);
      }`,
    final: /* glsl */`
      outgoingLight = reflectedLight.directDiffuse * mix(1., gAO, .35) + reflectedLight.indirectDiffuse * gAO * gAO;
      vec3 alb = diffuseColor.rgb;
      { // the thread colours whatever it runs past
        float lit = smoothstep(2., -6., gA.g - uHeadS) * exp(-gA.r * .38) * exp(-max(vWP.y, 0.) * .33);
        outgoingLight += alb * uThread * lit * uGlow * (gN.y > .5 ? 1. : 1.5);
      }
      outgoingLight += alb * uTint * texelFetch(tH, ivec2(vCell), 0).g * smoothstep(-2.5, 0., vWP.y - vTop);
      for (int i = 0; i < ${MAX_LIGHTS}; i++) {
        if (uL[i].w <= 0.) continue;
        vec3 v = uL[i].xyz - vWP; float d2 = dot(v, v);
        outgoingLight += alb * uLC[i] * uL[i].w * max(dot(gN, v / sqrt(d2)) * .8 + .2, 0.) / (1. + d2 * .35) * mix(gAO, 1., .4);
      }`,
  });
  const fk = mat.customProgramCacheKey; mat.customProgramCacheKey = () => fk() + hq;

  const depth = new THREE.MeshDepthMaterial();
  depth.onBeforeCompile = (s) => {
    s.uniforms.tH = u.tH;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VH}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VB}`);
  };
  depth.customProgramCacheKey = () => 'fieldDepth';

  // unit column without a floor, instanced in square chunks so culling works
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const keep = [];
  for (let f = 0; f < 6; f++) if (f !== 3) for (let k = 0; k < 6; k++) keep.push(box.index.array[f * 6 + k]);

  const group = new THREE.Group();
  const CH = 22;
  for (let cz = 0; cz < H; cz += CH) for (let cx = 0; cx < W; cx += CH) {
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(keep);
    g.setAttribute('position', box.attributes.position);
    g.setAttribute('normal', box.attributes.normal);
    const w = Math.min(CH, W - cx), h = Math.min(CH, H - cz), cells = new Float32Array(w * h * 2);
    for (let j = 0, n = 0; j < h; j++) for (let i = 0; i < w; i++) { cells[n++] = cx + i; cells[n++] = cz + j; }
    g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 2));
    g.instanceCount = w * h;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x0 + cx + w / 2, 4, z0 + cz + h / 2), Math.hypot(w, h) / 2 + 9);
    const m = new THREE.Mesh(g, mat);
    m.customDepthMaterial = depth; m.castShadow = m.receiveShadow = true;
    group.add(m);
  }

  let shockI = 0;
  return {
    group, sim, u, flowData, tFlow,
    shock(x, z, amp = 2) { sim.uShock.value[shockI++ % 6].set(x, z, 0, amp); },
    update(dt) {
      for (const s of sim.uShock.value) s.z = Math.min(99, s.z + dt);
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(rt); renderer.render(simScene, simCam); renderer.setRenderTarget(prev);
    },
  };
}
