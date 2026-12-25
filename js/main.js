import * as THREE from 'three';
import { path, STOPS, DART_C, PAD_C, ODD } from './layout.js';
import { U, FOG, weather } from './glsl.js';
import { createField } from './field.js';
import { createThread, createClew } from './thread.js';
import { createPost } from './post.js';
import { createAriadne, createDart, createFlow, createMesh, createRocket } from './chambers.js';
import { loadModels } from './models.js';

const html = document.documentElement, $ = (s) => document.querySelector(s);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(max-width: 820px), (pointer: coarse)').matches;

// ── light and air for each chapter ───────────────────────────
const C = (h) => new THREE.Color(h);
const MOOD = {
  hero:    { hor: C('#e4ebf2'), zen: C('#8fabc9'), sun: C('#fff0da'), si: 3.1, sky: C('#b9cde6'), gr: C('#c9c4c0'), ai: 1.25, alb: C('#f4f5f6'), flo: C('#dfe5ec'), fog: 0.0092, glow: 0.55, el: 27, az: 205, st: 0, ui: 0 },
  ariadne: { hor: C('#a9cdf0'), zen: C('#3f7cc4'), sun: C('#fff3df'), si: 3.0, sky: C('#8fb8ee'), gr: C('#9fb0c8'), ai: 1.05, alb: C('#eef4fb'), flo: C('#6fa3dc'), fog: 0.0052, glow: 0.6, el: 34, az: 150, st: 0, ui: 0 },
  dart:    { hor: C('#ffc02e'), zen: C('#f28500'), sun: C('#fff1c4'), si: 3.0, sky: C('#ffc861'), gr: C('#e08a1a'), ai: 1.15, alb: C('#ffd05c'), flo: C('#ffe08c'), fog: 0.0085, glow: 0.5, el: 47, az: 215, st: 0, ui: 0 },
  flow:    { hor: C('#c4a4f7'), zen: C('#5f3fc9'), sun: C('#ffd9ec'), si: 2.5, sky: C('#a183ee'), gr: C('#7a5bc8'), ai: 1.2, alb: C('#cdb6fb'), flo: C('#7b58d6'), fog: 0.0062, glow: 0.6, el: 23, az: 128, st: 0, ui: 0 },
  mesh:    { hor: C('#15265c'), zen: C('#040718'), sun: C('#8ea9ff'), si: 0.85, sky: C('#2c4390'), gr: C('#10183c'), ai: 0.85, alb: C('#6f86c9'), flo: C('#2c3d7d'), fog: 0.0078, glow: 1.7, el: 38, az: 300, st: 1, ui: 1 },
  bench:   { hor: C('#2f8f8c'), zen: C('#06283c'), sun: C('#ffc79a'), si: 1.5, sky: C('#2f8590'), gr: C('#134650'), ai: 1.0, alb: C('#8fcac3'), flo: C('#3f8f90'), fog: 0.0085, glow: 1.0, el: 13, az: 118, st: 0.35, ui: 1 },
  contact: { hor: C('#eef1f3'), zen: C('#b9c9d9'), sun: C('#ffe9cd'), si: 3.5, sky: C('#c3d2e4'), gr: C('#c9c4c0'), ai: 1.0, alb: C('#f6f5f3'), flo: C('#e4e8ed'), fog: 0.0009, glow: 0.5, el: 25, az: 222, st: 0, ui: 0 },
};
const cur = Object.fromEntries(Object.entries(MOOD.hero).map(([k, v]) => [k, v.isColor ? v.clone() : v]));
function mood(a, b, t) {
  for (const k in cur) { if (cur[k].isColor) cur[k].lerpColors(MOOD[a][k], MOOD[b][k], t); else cur[k] = mix(MOOD[a][k], MOOD[b][k], t); }
}

// ── camera set-ups: where to stand, what to look at ──────────
const CAM = {
  hero:    { p: V(-62, 4.0, -1.6), l: V(-24, 9.2, -1.6), fov: 38, cap: [4, 5], side: 0 },
  ariadne: { p: V(67.5, 45, -17), l: V(68, 0, -69), fov: 40, cap: [3, -6], side: 1 },
  dart:    { p: V(69, 13.5, 11), l: V(71.5, 3.6, -19), fov: 38, cap: [4, 13], side: 1 },
  flow:    { p: V(146, 27, -8), l: V(146, 2, -70), fov: 42, cap: [12, -5], side: 1 },
  mesh:    { p: V(219, 35, 46), l: V(219, 9, -24), fov: 40, cap: [4, 4], side: 1 },
  bench:   { p: V(279, 13, 11), l: V(262, 6.3, -18.5), fov: 36, cap: [8, 14], side: 1 },
};
const FINAL = { l: V(127, 0, -33), w: 408, d: 118 };

async function start() {
  const canvas = $('#world');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;

  const fontReady = document.fonts.load('900 200px "Big Shoulders"', 'HAMZA').catch(() => 0);
  const [models] = await Promise.all([loadModels('./assets/landmarks.bin'), Promise.race([fontReady, new Promise((r) => setTimeout(r, 2500))])]);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, 0.3, 1600);
  const field = createField(renderer, { hq: !small }), thread = createThread(), clew = createClew(small ? { turns: 110, seg: 34 } : {});
  const post = createPost(renderer, { samples: 4, dof: !small });
  scene.add(field.group, thread.mesh, clew.mesh);

  // ground beyond the slab
  const ground = new THREE.Mesh(new THREE.CircleGeometry(2600, 64).rotateX(-Math.PI / 2), weather(new THREE.MeshLambertMaterial({ color: '#fff' })));
  ground.position.y = -0.4; ground.receiveShadow = true; scene.add(ground);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: U,
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; uniform float uStars, uTime; ${FOG}
      float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      void main(){ vec3 n = normalize(d); vec3 c = mix(airlight(n), uZenith, pow(smoothstep(-.02, .75, n.y), .8));
        float s = max(dot(n, uSunDir), 0.); c += uSunCol * (pow(s, 900.) * 2. + pow(s, 60.) * .16) * (1. - uStars);
        vec3 g = n * 150., i = floor(g); float r = h(i); float m = smoothstep(.42, 0., length(fract(g) - .5)) * step(.988, r);
        c += vec3(.8, .88, 1.) * m * uStars * smoothstep(0., .25, n.y) * (1.5 + sin(uTime * 2. + r * 900.)) * 1.4;
        gl_FragColor = vec4(c, 1.); }`,
  }));
  sky.frustumCulled = false; scene.add(sky);

  const sun = new THREE.DirectionalLight('#fff', 3); sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 2048 : 4096, small ? 2048 : 4096); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; sun.shadow.radius = 2.2;
  const hemi = new THREE.HemisphereLight('#fff', '#888', 1); scene.add(sun, sun.target, hemi);
  { // soft studio reflections for the CAD models
    const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer);
    s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide,
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec3 d; void main(){ vec3 n = normalize(d); float k = smoothstep(-.3, .9, n.y); k = mix(.22, .95, k) + 2.4 * smoothstep(.86, .93, dot(n, normalize(vec3(-.6, .7, .5)))) + 1.2 * smoothstep(.9, .95, dot(n, normalize(vec3(.9, .25, -.2)))); gl_FragColor = vec4(vec3(k), 1.); }' })));
    scene.environment = pm.fromScene(s, 0.03).texture; pm.dispose();
  }

  // ── the name, standing on the horizon like buildings ───────
  const title = new THREE.Group(); scene.add(title);
  const titleU = { tT: { value: null }, uCut: { value: 0 } };
  let titleSize = V(1, 1, 1);
  {
    const lines = ['HAMZA', 'JEELANI'], cv = document.createElement('canvas'), x = cv.getContext('2d');
    const FW = 2048, font = (s) => `900 ${s}px "Big Shoulders", "Arial Narrow", Impact, sans-serif`;
    let y = 0; const rows = lines.map((t) => { x.font = font(400); const m = x.measureText(t), k = FW / (m.actualBoundingBoxRight + m.actualBoundingBoxLeft), h = m.actualBoundingBoxAscent * k; const r = { t, s: 400 * k, h, l: m.actualBoundingBoxLeft * k, y }; y += h + 70; return r; });
    cv.width = FW + 16; cv.height = Math.ceil(y - 70) + 16;
    rows.forEach((r) => { x.font = font(r.s); x.fillStyle = '#fff'; x.fillText(r.t, 8 + r.l, 8 + r.y + r.h); });
    const tx = new THREE.CanvasTexture(cv); tx.anisotropy = 8; titleU.tT.value = tx;
    titleSize.set(1, cv.height / cv.width, 1);
    const LAY = 26, g = new THREE.PlaneGeometry(1, cv.height / cv.width).translate(0, cv.height / cv.width / 2, 0);
    const mk = (front) => { const m = weather(new THREE.MeshLambertMaterial({ color: front ? '#e2260f' : '#a5180a', side: THREE.DoubleSide }), {
      uniforms: titleU, vertexHead: 'varying vec2 vT;', vertex: 'vT = uv;', head: 'varying vec2 vT; uniform sampler2D tT;', color: 'if (texture2D(tT, vT).a < .5) discard;', final: 'outgoingLight = mix(addFog(outgoingLight, vWP), diffuseColor.rgb * .92, .88);', noFog: true }); return m; };
    const face = mk(true), side = mk(false), depth = new THREE.MeshDepthMaterial({ alphaTest: 0.5, map: tx, side: THREE.DoubleSide });
    for (let i = 0; i < LAY; i++) { const m = new THREE.Mesh(g, i ? side : face); m.position.z = -i * 0.0032; m.castShadow = i === 0 || i === LAY - 1; m.receiveShadow = !i; m.customDepthMaterial = depth; title.add(m); }
    title.rotation.y = -Math.PI / 2;
  }

  // ── floating labels ────────────────────────────────────────
  const tagBox = $('#tags'), tags = [];
  function label(text, cls, pos, group) {
    const el = document.createElement(cls === 'map' ? 'a' : 'span'); el.className = `tag ${cls}`; el.textContent = text; tagBox.append(el);
    const t = { el, pos, group, k: 0, off: V(0, 0, 0) }; tags.push(t); return t;
  }
  const inGroup = (g) => (text, cls, pos) => label(text, cls, pos, g);
  const ariadne = createAriadne({ field, label: inGroup('ariadne') });
  const dart = createDart({ field, models, label: inGroup('dart') });
  const flow = createFlow({ field });
  const mesh = createMesh({ field, models, label: inGroup('mesh') });
  const rocket = createRocket({ models });
  scene.add(ariadne.root, dart.root, mesh.root, rocket.root);
  for (const [id, text, x, z] of [['ariadne', 'Ariadne', 14, -92], ['dart', 'DART', 71, -19], ['flowstate', 'FlowState', 148, -49], ['mesh', 'MeshForge', 218, -49], ['bench', 'The bench', 262, -19]]) {
    const t = label(text, 'map', V(x, 0, z), 'map'); t.el.href = '#' + id;
  }

  // ── timeline from the document ─────────────────────────────
  const secs = [...document.querySelectorAll('[data-stop]')], KEY = secs.map((s) => s.dataset.stop);
  const S = [STOPS.hero, STOPS.ariadne, STOPS.dart, STOPS.flow, STOPS.mesh, STOPS.bench, STOPS.end];
  let holds = [], vw = 1, vh = 1, wide = true;
  function measure() {
    holds = secs.map((s, i) => { const c = s.querySelector('.stage'), y = s.offsetTop + (i ? c.parentElement.offsetTop - s.offsetTop : 0); return [i ? y : 0, Math.max(y, s.offsetTop + s.offsetHeight - vh)]; });
  }
  let quality = 1;
  function size() {
    vw = innerWidth; vh = canvas.clientHeight || innerHeight; wide = vw / vh > 1.05 && vw > 900;
    const pr = Math.min(devicePixelRatio || 1, small ? 1.4 : 1.75) * quality;
    renderer.setPixelRatio(1); renderer.setSize(Math.round(vw * pr), Math.round(vh * pr), false); post.setSize(Math.round(vw * pr), Math.round(vh * pr));
    camera.aspect = vw / vh; measure();
  }
  addEventListener('resize', size); size(); new ResizeObserver(measure).observe(document.body);

  let sy = scrollY;
  const goTo = (id) => { const i = secs.findIndex((s) => s.id === id); if (i < 0) return false; const y = i ? mix(holds[i][0], holds[i][1], 0.12) : 0; if (still || Math.abs(y - scrollY) > vh * 9) { scrollTo(0, y); if (still) sy = y; } else scrollTo({ top: y, behavior: 'smooth' }); return true; };
  document.addEventListener('click', (e) => { const a = e.target.closest('a[href^="#"]'); if (a && goTo(a.hash.slice(1))) { e.preventDefault(); history.replaceState(null, '', a.hash); $('#index')?.removeAttribute('open'); } });
  // tabbing into a card brings the world along
  document.addEventListener('focusin', (e) => { const s = e.target.closest?.('[data-stop]'); if (s && e.target.matches(':focus-visible')) { const i = secs.indexOf(s); if (sy < holds[i][0] - vh * 0.3 || sy > holds[i][1] + vh * 0.3) goTo(s.id); } });

  // ── pointer ────────────────────────────────────────────────
  const ptr = new THREE.Vector2(9, 9), ray = new THREE.Raycaster(), plane = new THREE.Plane(V(0, 1, 0), 0), hit = V(0, 0, 0);
  let ptrOn = 0, active = 'hero', lx = 0, ly = 0, par = new THREE.Vector2(), parS = new THREE.Vector2();
  addEventListener('pointermove', (e) => {
    ptr.set((e.clientX / vw) * 2 - 1, 1 - (e.clientY / vh) * 2); par.copy(ptr);
    flow.stir(Math.hypot(e.clientX - lx, e.clientY - ly) / 420); lx = e.clientX; ly = e.clientY;
    ptrOn = e.target.closest?.('.card, header') ? 0 : 1;
  }, { passive: true });
  addEventListener('pointerdown', (e) => { lx = e.clientX; ly = e.clientY; if (!e.target.closest?.('.card, header')) { ptr.set((lx / vw) * 2 - 1, 1 - (ly / vh) * 2); ptrOn = 1; } }, { passive: true });
  document.addEventListener('pointerleave', () => { ptrOn = 0; });
  const cast = (y) => { ray.setFromCamera(ptr, camera); plane.constant = -y; return ray.ray.intersectPlane(plane, hit); };
  addEventListener('click', (e) => {
    if (e.target.closest('a, button, .card, header')) return;
    ptr.set((e.clientX / vw) * 2 - 1, 1 - (e.clientY / vh) * 2);
    if (active === 'mesh') { ray.setFromCamera(ptr, camera); const h = ray.intersectObjects(mesh.hit)[0]; if (h) return mesh.toggle(h.object.userData.i); }
    const p = cast(3); if (!p) return;
    field.shock(p.x, p.z, active === 'contact' ? 9 : 4);
    if (Math.hypot(p.x - ODD.x, p.z - ODD.z) < (active === 'contact' ? 5 : 2.5)) { const f = $('#flag'); f.hidden = false; f.querySelector('button').focus({ preventScroll: true }); }
  });
  $('#flag button').addEventListener('click', () => { $('#flag').hidden = true; });

  // ── the frame ──────────────────────────────────────────────
  const st = { p: V(0, 0, 0), l: V(0, 0, 0), fov: 38, cap: new THREE.Vector2(), side: 0 }, tmp = V(0, 0, 0), tmp2 = V(0, 0, 0), q = new THREE.Quaternion(), ax = V(0, 0, 0);
  const pose = (k, o, t) => {
    const c = CAM[k], sw = still ? 0 : 1;
    // stand further back when the screen is narrow, so the subject still fits
    const need = { hero: 1, ariadne: 1.45, dart: 0.85, flow: 1.3, mesh: 1.45, bench: 0.6 }[k], back = k === 'hero' ? 1 : Math.max(1, need / Math.min(camera.aspect, wide ? 9 : camera.aspect * 1.1) * (wide ? 0.8 : 1));
    o.p.copy(c.p).sub(c.l).multiplyScalar(back).add(c.l);
    if (k !== 'hero') { const a = Math.sin(t * 0.16) * 0.05 * sw + parS.x * 0.07 * sw; tmp.copy(o.p).sub(c.l).applyAxisAngle(ax.set(0, 1, 0), -a); o.p.copy(c.l).add(tmp); }
    else { o.p.x -= camera.aspect < 0.9 ? 11 : 0; o.p.y += parS.y * 0.6 * sw; o.p.z += parS.x * 0.9 * sw; }
    o.l.copy(c.l); o.fov = c.fov; o.cap.set(c.cap[0], c.cap[1]); o.side = c.side; return o;
  };
  const A = { p: V(), l: V(), cap: new THREE.Vector2() }, B = { p: V(), l: V(), cap: new THREE.Vector2() };
  [A, B].forEach((o) => { o.p.set(0, 0, 0); o.l.set(0, 0, 0); });
  let head = STOPS.hero, time = 0, shown = null, uiMode = -1, alt = 0, ink = 0;
  const lightDir = V(0, 1, 0), ballPos = V(0, 0, 0), up = V(0, 1, 0);
  let snap = true;

  function frame(dt) {
    time += dt; if (!still) U.uTime.value = time;
    sy = snap || still ? scrollY : sy + (scrollY - sy) * (1 - Math.exp(-dt * 6.5));
    parS.lerp(par, 1 - Math.exp(-dt * 3));

    // which stretch of the story are we on?
    let i = 0; while (i < holds.length - 1 && sy > holds[i][1]) i++;
    let from, to, u; // u: 0..1 along a journey; at a stop from === to
    if (sy >= holds[i][0] || i === 0) { from = to = i; u = 0; } else { from = i - 1; to = i; u = clamp((sy - holds[from][1]) / (holds[to][0] - holds[from][1])); }
    if (still && from !== to) { from = to = u < 0.5 ? from : to; u = 0; }
    const near = u < 0.5 ? from : to; active = KEY[near];
    const creep = from === to ? clamp((sy - holds[from][0]) / Math.max(1, holds[from][1] - holds[from][0])) : 0;

    const lift = from === 5 && to === 6 ? u : from === 6 ? 1 : 0;           // the launch
    let s = from === to ? S[from] : mix(S[from], S[to], to === 6 ? smooth(0, 0.3, u) : mix(u, smooth(0, 1, u), 0.75));
    head = s;
    mood(KEY[from], KEY[to], to === 6 && from !== 6 ? smooth(0.42, 0.86, u) : smooth(0.28, 0.72, u));

    // ── camera ──
    if (from !== 6 && lift === 0) {
      if (from === to) { pose(KEY[from], st, time); }
      else {
        pose(KEY[from], A, time); pose(KEY[to], B, time);
        path.atSoft(s - 17, tmp); path.atSoft(s + 9, tmp2);
        const w0 = 1 - smooth(0, 0.27, u), w1 = smooth(0.7, 1, u), w = 1 - w0 - w1, dip = Math.sin(u * Math.PI);
        const cy = 10.5 - 2.4 * dip + Math.sin(u * 9) * 0.9;
        st.p.set(tmp.x * w, cy * w, tmp.z * w).addScaledVector(A.p, w0).addScaledVector(B.p, w1);
        tmp2.lerp(path.at(s, ax), 0.45); st.l.set(tmp2.x * w, 1.6 * w, tmp2.z * w).addScaledVector(A.l, w0).addScaledVector(B.l, w1);
        st.fov = A.fov * w0 + B.fov * w1 + 50 * w; st.cap.set(A.cap.x * w0 + B.cap.x * w1 + 4.5 * w, A.cap.y * w0 + B.cap.y * w1 + 5 * w); st.side = A.side * w0 + B.side * w1;
      }
      alt = 0;
    } else {
      alt = 760 * Math.pow(clamp((lift - 0.1) / 0.9), 2.5);
      pose('bench', A, time);
      const y = Math.min(alt, 300), k = smooth(0.04, 0.3, lift), sw = lift * 2.1;
      B.p.set(PAD_C.x + Math.sin(0.6 + sw) * 25, 7 + y * 0.93, PAD_C.z + Math.cos(0.6 + sw) * 25); B.l.set(PAD_C.x, 7 + y * 1.0 - smooth(20, 200, y) * 32, PAD_C.z);
      st.p.lerpVectors(A.p, B.p, k); st.l.lerpVectors(A.l, B.l, k); st.fov = mix(A.fov, 46, k); st.cap.set(6, 10); st.side = 1 - k;
      const e = smooth(0.5, 1, lift);
      if (e > 0) {
        const f = 40, th = Math.tan((f / 2) * Math.PI / 180), dist = Math.max((wide ? FINAL.w : 386) / 2 / (th * camera.aspect), (FINAL.d * (wide ? 1.45 : 1.3)) / 2 / th) * mix(1, 0.97, creep);
        const fz = wide ? 22 : 0; // leave a strip of the slab free for the last card
        tmp.set(FINAL.l.x + parS.x * dist * 0.02, dist, FINAL.l.z + dist * 0.16 + fz - parS.y * dist * 0.02); tmp2.copy(FINAL.l); tmp2.z += fz + (wide ? 0 : dist * 0.1);
        st.p.lerp(tmp, e); st.l.lerp(tmp2, e); st.fov = mix(st.fov, f, e); st.side *= 1 - e;
      }
    }
    camera.position.copy(st.p); camera.up.copy(up); camera.lookAt(st.l); camera.fov = st.fov; camera.near = clamp(st.p.y * 0.02, 0.3, 6);
    // slide the picture aside to make room for the card
    const sx = wide ? -0.155 * st.side : 0, syy = wide ? 0 : 0.2 * st.side + (active === 'hero' && from === to ? 0.02 : 0);
    camera.setViewOffset(vw, vh, sx * vw, syy * vh, vw, vh); camera.updateProjectionMatrix(); camera.updateMatrixWorld();

    // ── the clew: rolling without slipping, shrinking as it pays out ──
    const R = mix(2.55, 0.95, Math.pow(s / path.length, 0.8));
    path.at(s + R * 0.2, tmp); tmp.y = R + 0.05; tmp2.subVectors(tmp, ballPos); tmp2.y = 0; const roll = tmp2.length();
    if (roll > 1e-4 && roll < 60) { ax.set(tmp2.z, 0, -tmp2.x).normalize(); clew.mesh.quaternion.premultiply(q.setFromAxisAngle(ax, roll / R)); }
    ballPos.copy(tmp);
    if (active === 'hero' && !still) { clew.mesh.quaternion.premultiply(q.setFromAxisAngle(ax.set(0.1, 1, 0.05).normalize(), dt * 0.16)); }
    clew.mesh.position.copy(tmp); clew.mesh.scale.setScalar(R); thread.set(s);
    const above = smooth(60, 330, st.p.y); // the thread must survive being seen from a kilometre up
    thread.u.uThick.value = mix(0.34, 1.0, above); thread.u.uEmit.value = mix(0.12, 0.6, Math.max(cur.st, above * 0.5));
    clew.u.uEmit.value = 0.05 + cur.st * 0.5;

    // ── title ──
    const hv = active === 'hero' || (from === 0 && u < 0.6) ? 1 : 0; title.visible = !!hv;
    if (hv) {
      const D = 66, th = Math.tan(19 * Math.PI / 180), W = 2 * D * th * camera.aspect * (wide ? 0.8 : 0.9), hMax = 2 * D * th * (wide ? 0.55 : 0.5), w = Math.min(W, hMax / titleSize.y);
      title.scale.set(w, w * (camera.aspect < 0.8 ? 1.25 : 1), w); title.position.set(-62 + D, (wide ? 7.6 : 13) - smooth(0.0, 0.42, u) * w * titleSize.y * 1.5, -1.6);
    }

    // ── chambers ──
    const at = (k) => { const n = KEY.indexOf(k); return from === n && to === n ? 1 : to === n ? smooth(0.55, 0.9, u) : from === n ? 1 - smooth(0.1, 0.45, u) : 0; };
    const wA = at('ariadne'), wD = at('dart'), wF = at('flow'), wM = at('mesh');
    const vis = (o, k) => { o.visible = near === k || from === k || to === k; };
    vis(ariadne.root, 1); vis(dart.root, 2); vis(mesh.root, 4); rocket.root.visible = near >= 4;
    if (lift > 0.75) ariadne.root.visible = dart.root.visible = false;
    const L = field.u.uL.value, LC = field.u.uLC.value; L.forEach((l) => { l.w = 0; });
    if (wA > 0) ariadne.update(dt, wA > 0.75);
    if (wD > 0) {
      const g = dart.root.visible && dart.update(dt, wD > 0.5);
      if (g) { L[0].set(g.x, g.y + 1.5, g.z, (g.lock ? 5 : 1.6) * wD); LC[0].set(g.lock ? '#ff2408' : '#fff0c0'); }
    }
    flow.update(dt, wF);
    if (wM > 0) {
      const b = mesh.update(dt, wM > 0.6);
      mesh.towers.forEach((t, n) => { L[n + 1].set(t.top.x, t.top.y - 2, t.top.z, t.k * 9 * wM); LC[n + 1].set('#ff4a2a'); });
      L[0].set(b.x, b.y - 2, b.z, 16 * wM); LC[0].set('#ffb79c');
    }
    const burn = smooth(0.05, 0.12, lift);
    if (rocket.root.visible) { rocket.update(time, alt, burn); if (burn > 0 && alt < 200) { L[11].set(PAD_C.x, 2.5 + alt, PAD_C.z, burn * 60 * (1 - alt / 200) * (0.9 + 0.1 * Math.sin(time * 50))); LC[11].set('#ffa35c'); } }

    // ── light ──
    const el = cur.el * Math.PI / 180, az = cur.az * Math.PI / 180;
    lightDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * -Math.cos(az)); U.uSunDir.value.copy(lightDir);
    U.uHorizon.value.copy(cur.hor); U.uZenith.value.copy(cur.zen); U.uSunCol.value.copy(cur.sun); U.uFog.value = cur.fog * mix(1, 0.12, smooth(40, 260, st.p.y)); U.uStars.value = cur.st;
    sun.color.copy(cur.sun); sun.intensity = cur.si; hemi.color.copy(cur.sky); hemi.groundColor.copy(cur.gr); hemi.intensity = cur.ai * 1.5; scene.environmentIntensity = mix(0.55, 0.42, cur.st);
    ground.material.color.copy(cur.flo).multiplyScalar(0.96);
    const far = lift > 0.4 ? smooth(0.4, 0.75, lift) : 0;
    const c = tmp.copy(st.l); if (from !== to && lift === 0) c.lerp(ballPos, 0.6); c.y = 0; c.lerp(tmp2.set(124, 0, -40), far);
    const span = mix(clamp(st.p.distanceTo(st.l) * 1.15, 46, 95), 235, far), texel = (span * 2) / sun.shadow.mapSize.x;
    const cam = sun.shadow.camera;
    if (Math.abs(cam.right - span) > 0.5) { cam.left = cam.bottom = -span; cam.right = cam.top = span; cam.near = 1; cam.far = 900; cam.updateProjectionMatrix(); }
    // move the shadow frustum in whole texels, in light space, so edges never crawl
    ax.crossVectors(up, lightDir).normalize(); const bx = c.dot(ax), v2 = V(0, 0, 0).crossVectors(lightDir, ax), by = c.dot(v2);
    c.addScaledVector(ax, Math.round(bx / texel) * texel - bx).addScaledVector(v2, Math.round(by / texel) * texel - by);
    sun.target.position.copy(c); sun.position.copy(c).addScaledVector(lightDir, 420); sun.target.updateMatrixWorld();

    // ── labyrinth ──
    const F = field.sim; F.uTime.value = time; F.uHead.value = s; F.uAll.value = Math.max(far, smooth(0.14, 0.34, lift)); F.uCam.value.copy(st.p); F.uTgt.value.copy(st.l);
    if (from === to) F.uTgt.value.y = Math.min(F.uTgt.value.y, 1.6); // keep sightlines open right down to the ground
    if (active === 'hero') F.uTgt.value.set(-41, 3.2, -2.5);
    if (from !== to && lift === 0) F.uTgt.value.lerp(ballPos, Math.sin(u * Math.PI) ** 2);
    F.uCap.value.copy(st.cap).multiplyScalar(1 - far); if (far > 0.5) F.uCam.value.set(0, 900, 0), F.uTgt.value.set(0, 900, 0);
    F.uFocus.value.copy(from === to ? st.l : ballPos);
    if (from !== to && lift === 0) F.uFocus.value.lerpVectors(st.l, ballPos, 0.5);
    const pw = ptrOn && !still ? 1 : 0; const gp = ptrOn ? cast(active === 'dart' ? 1.1 : 4) : null;
    if (gp) { F.uPtr.value.x = mix(F.uPtr.value.x, gp.x, snap ? 1 : 0.35); F.uPtr.value.y = mix(F.uPtr.value.y, gp.z, snap ? 1 : 0.35); if (active === 'dart' && Math.hypot(gp.x - DART_C.x, gp.z - DART_C.z) < 26) dart.pointer(gp); }
    F.uPtr.value.z += ((gp ? pw * (active === 'contact' ? 1.8 : 1) : 0) - F.uPtr.value.z) * Math.min(1, dt * 5);
    ink += ((lift > 0.62 ? 1 : 0) - ink) * (1 - Math.exp(-dt * (lift > 0.62 ? 1.1 : 6))); if (snap && lift > 0.62) ink = 1;
    field.u.uInk.value = ink > 0.001 ? ink * (path.length + 40) : -20;
    field.u.uAlbedo.value.copy(cur.alb); field.u.uFloor.value.copy(cur.flo); field.u.uGlow.value = cur.glow; field.u.uHeadS.value = s; field.u.uTint.value.set('#ff5a7a').multiplyScalar(0.9);
    field.update(dt);

    // ── interface ──
    const ui = cur.ui > (to === 6 ? 0.75 : 0.5) ? 1 : 0; if (ui !== uiMode) { uiMode = ui; html.dataset.sky = ui ? 'night' : 'day'; }
    if (shown !== near) { shown = near; document.querySelectorAll('header [href^="#"]').forEach((a) => { const on = a.hash === '#' + secs[near].id; a.toggleAttribute('aria-current', on); }); html.dataset.at = active; }
    const wT = { ariadne: wA, dart: wD, mesh: wM, map: smooth(0.93, 1, lift) };
    for (const t of tags) {
      const k = wT[t.group] > 0.85 ? 1 : 0; if (k !== t.k) { t.k = k; t.w = t.el.offsetWidth / 2 + 6; t.el.classList.toggle('on', !!k); }
      if (k) { t.off.copy(t.pos).project(camera); t.el.style.transform = `translate(${(Math.abs(t.off.x) < 1.15 ? clamp((t.off.x + 1) / 2 * vw, t.w, vw - t.w) : -999).toFixed(1)}px,${((1 - t.off.y) / 2 * vh).toFixed(1)}px) translate(-50%,-50%)`; }
    }

    // ── focus ──
    const fd = active === 'hero' ? st.p.distanceTo(ballPos) : from !== to && lift === 0 ? mix(st.p.distanceTo(st.l), st.p.distanceTo(ballPos), Math.sin(u * Math.PI)) : st.p.distanceTo(st.l);
    post.coc.focus.value = fd; post.coc.range.value = active === 'hero' ? 7 : fd * 0.34; post.coc.aper.value = lift > 0.3 ? 0 : active === 'hero' && from === to ? 0.05 : active === 'bench' ? 0.25 : 0.5;
    post.out.time.value = still ? 0 : time; post.out.bloom.value = mix(0.035, 0.1, cur.st); post.out.expo.value = 1;
    sky.position.copy(st.p); sky.position.y = 0;
    renderer.info.reset(); post.render(scene, camera);
    snap = false;
  }

  // ── run, and back off gracefully on slower machines ────────
  let last = performance.now(), slow = 0, count = 0;
  frame(0.016); snap = true; frame(0.016);
  html.classList.add('ready');
  if (location.hash.length > 1) { goTo(location.hash.slice(1)); snap = true; }
  const loop = (now) => {
    const raw = now - last; last = now; const dt = Math.min(raw / 1000, 0.05);
    if (raw < 400 && ++count > 40) { slow += ((raw > 24 ? 1 : 0) - slow) * 0.03; if (slow > 0.7 && quality > 0.5) { quality *= 0.82; slow = 0; count = 0; if (quality < 0.75 && sun.shadow.mapSize.x > 2048) { sun.shadow.mapSize.set(2048, 2048); sun.shadow.map?.dispose(); sun.shadow.map = null; } size(); } }
    if (!window.__hold) frame(dt);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  // small handle for debugging and for taking stills
  window.clew = { frame, camera, info: renderer.info, holds: () => holds, snap: () => { snap = true; }, field, get quality() { return quality; } };
  canvas.addEventListener('webglcontextlost', () => html.classList.replace('live', 'flat'));
  console.log('%cYou opened the console. Good instinct.', 'font:700 16px sans-serif;color:#e2331d'); console.log('One block out of 68,640 is the wrong colour. It is somewhere behind the m.');
}

start().catch((e) => { console.error(e); html.classList.remove('live'); html.classList.add('flat'); });
