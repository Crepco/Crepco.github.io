// The thread (three plies, twisted) and the clew it unwinds from.
import * as THREE from 'three';
import { path } from './layout.js';
import { weather, U } from './glsl.js';

export function createThread() {
  const PLY = 3, RAD = 5, n = path.n;
  const pos = new Float32Array(n * PLY * RAD * 3), off = new Float32Array(n * PLY * RAD * 3), nor = new Float32Array(n * PLY * RAD * 3);
  const idx = new Uint32Array((n - 1) * PLY * RAD * 6);
  let v = 0, q = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let tx = path.xz[b * 2] - path.xz[a * 2], tz = path.xz[b * 2 + 1] - path.xz[a * 2 + 1];
    const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const sx = -tz, sz = tx; // sideways
    for (let p = 0; p < PLY; p++) {
      const tw = i * path.step * 2.9 + (p / PLY) * Math.PI * 2;
      const cy = Math.sin(tw) * 0.54, cs = Math.cos(tw) * 0.54;
      for (let r = 0; r < RAD; r++) {
        const an = (r / RAD) * Math.PI * 2, ny = Math.sin(an), ns = Math.cos(an);
        pos.set([path.xz[i * 2], 0, path.xz[i * 2 + 1]], v);
        off.set([sx * (cs + ns * 0.52), cy + ny * 0.52, sz * (cs + ns * 0.52)], v);
        nor.set([sx * ns, ny, sz * ns], v);
        v += 3;
        if (i < n - 1) {
          const A = (i * PLY + p) * RAD + r, B = (i * PLY + p) * RAD + (r + 1) % RAD, C = A + PLY * RAD, D = B + PLY * RAD;
          idx.set([A, C, B, B, C, D], q); q += 6;
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aOff', new THREE.BufferAttribute(off, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const u = { uThick: { value: 0.34 }, uEmit: { value: 0.2 } };
  const mat = weather(new THREE.MeshStandardMaterial({ color: '#e2210c', roughness: 0.75 }), {
    uniforms: u, vertexHead: 'attribute vec3 aOff; uniform float uThick;',
    vertex: 'transformed += aOff * uThick; transformed.y += uThick * 1.05;',
    head: 'uniform float uEmit;', emissive: 'totalEmissiveRadiance += uThread * uEmit;',
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
  const depth = new THREE.MeshDepthMaterial();
  depth.onBeforeCompile = (s) => {
    s.uniforms.uThick = u.uThick;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aOff; uniform float uThick;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += aOff * uThick; transformed.y += uThick * 1.05;');
  };
  mesh.customDepthMaterial = depth;
  return {
    mesh, u,
    set(head) { g.setDrawRange(0, Math.max(0, Math.min(n - 1, Math.floor(head / path.step))) * PLY * RAD * 6); },
  };
}

// yarn look for any tube with uv (x along, y around)
const YARN = {
  vertexHead: 'varying vec2 vYarn;', vertex: 'vYarn = uv;',
  head: 'varying vec2 vYarn; uniform float uEmit, uRep;',
  color: `float tw = fract(vYarn.x * uRep + vYarn.y * 2.);
    float groove = smoothstep(0., .22, tw) * smoothstep(1., .78, tw);
    float fib = fract(sin(dot(floor(vec2(vYarn.x * uRep * 9., vYarn.y * 22. + vYarn.x * uRep * 14.)), vec2(12.9898, 78.233))) * 43758.5453);
    diffuseColor.rgb *= mix(.3, 1., groove) * (.8 + .26 * fib);`,
  final: `{ float rim = pow(1. - max(dot(normal, normalize(vViewPosition)), 0.), 2.6);
    outgoingLight += diffuseColor.rgb * rim * (uHorizon * .4 + uSunCol * .1); }`,
  emissive: 'totalEmissiveRadiance += uThread * uEmit * .5;',
};

function tubeFrom(pts, radius, radial) {
  const n = pts.length, P = new Float32Array(n * (radial + 1) * 3), N = P.slice(), UV = new Float32Array(n * (radial + 1) * 2), I = [];
  const t = new THREE.Vector3(), up = new THREE.Vector3(), side = new THREE.Vector3(), o = new THREE.Vector3();
  let len = 0;
  for (let i = 0; i < n; i++) {
    t.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    up.copy(pts[i]).normalize(); side.crossVectors(t, up).normalize(); up.crossVectors(side, t);
    if (i) len += pts[i].distanceTo(pts[i - 1]);
    for (let r = 0; r <= radial; r++) {
      const a = (r / radial) * Math.PI * 2, k = i * (radial + 1) + r;
      o.copy(up).multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a));
      N.set([o.x, o.y, o.z], k * 3);
      P.set([pts[i].x + o.x * radius, pts[i].y + o.y * radius, pts[i].z + o.z * radius], k * 3);
      UV.set([len, r / radial], k * 2);
      if (i < n - 1 && r < radial) { const A = k, B = k + 1, C = k + radial + 1; I.push(A, B, C, B, C + 1, C); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(UV, 2)); g.setIndex(I);
  return g;
}

export function createClew({ turns = 210, seg = 40 } = {}) {
  const pts = [], m = new THREE.Matrix4(), e = new THREE.Euler();
  for (let i = 0; i < turns * seg; i++) {
    const a = (i / seg) * Math.PI * 2, k = i / (turns * seg);
    e.set(a * 0.0619 + Math.sin(a * 0.011) * 0.5, a * 0.0383, a * 0.0101);
    const r = 0.9 + 0.075 * k + 0.018 * Math.sin(a * 0.31) + 0.012 * Math.sin(a * 1.7);
    pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0.16 * Math.sin(a * 0.19) * r).setLength(r).applyMatrix4(m.makeRotationFromEuler(e)));
  }
  const u = { uEmit: { value: 0.1 }, uRep: { value: 11 } };
  const mat = weather(new THREE.MeshStandardMaterial({ color: '#c81504', roughness: 0.9 }), { ...YARN, uniforms: u });
  const yarn = new THREE.Mesh(tubeFrom(pts, 0.034, 6), mat);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.9, 32, 20), weather(new THREE.MeshStandardMaterial({ color: '#5a0a04', roughness: 1 })));
  yarn.castShadow = yarn.receiveShadow = true;
  const spin = new THREE.Group(); spin.add(yarn, core);
  return { mesh: spin, u };
}

export { YARN, tubeFrom };
