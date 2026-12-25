// Five working toys, one per letter.
import * as THREE from 'three';
import { NODES, EDGES, INFERRED, DART_C, PAD_C, TOWERS, LINKS, TOWER_Y } from './layout.js';
import { weather } from './glsl.js';
import { YARN, tubeFrom } from './thread.js';
import { FLOW_W, FLOW_H } from './field.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const $ = (s) => document.querySelector(s);
const std = (color, o = {}) => weather(new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o }));

export const MATS = {
  white: std('#f3f1ec', { roughness: 0.42 }),
  dark: std('#2a2d33', { roughness: 0.38, metalness: 0.35 }),
  metal: std('#a9afb8', { roughness: 0.28, metalness: 0.9 }),
  red: std('#e2331d', { roughness: 0.45 }),
  glass: std('#0b1018', { roughness: 0.06, metalness: 0.2 }),
  panel: std('#16264d', { roughness: 0.2, metalness: 0.3 }),
  board: std('#1c6b4a', { roughness: 0.5 }),
};

function shadowy(o) { o.traverse((m) => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; } }); return o; }

const yarnMat = (color = '#e8230d', emit = 0.35, rep = 1.4) => {
  return weather(new THREE.MeshStandardMaterial({ color, roughness: 0.8 }), { ...YARN, uniforms: { uEmit: { value: emit }, uRep: { value: rep } } });
};
function arc(a, b, lift, radius, mat, n = 40) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push(V(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t + Math.sin(t * Math.PI) * lift, a.z + (b.z - a.z) * t + 1e-3 * i)); }
  const g = tubeFrom(pts, radius, 8), m = new THREE.Mesh(g, mat);
  m.castShadow = true; m.frustumCulled = false; m.userData = { n, set(k) { g.setDrawRange(0, Math.round(clamp(k) * n) * 8 * 6); m.visible = k > 0; } };
  m.userData.set(0);
  return m;
}

// ── h: Ariadne ───────────────────────────────────────────────
export function createAriadne({ field, label }) {
  const root = new THREE.Group();
  const lathe = (p) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 40);
  const G = {
    user: [lathe([[0, 0], [1.15, 0], [1.15, 0.35], [0.8, 0.6], [0.5, 1.5], [0.42, 2.1], [0.75, 2.3], [0.42, 2.45], [0.4, 2.5]]), new THREE.SphereGeometry(0.78, 32, 20).translate(0, 3.1, 0)],
    group: [new THREE.BoxGeometry(1, 3.4, 1).translate(-0.75, 1.7, 0.2), new THREE.BoxGeometry(1, 4.4, 1).translate(0.35, 2.2, -0.45), new THREE.BoxGeometry(1, 2.4, 1).translate(0.8, 1.2, 0.8)],
    computer: [new THREE.BoxGeometry(2.6, 0.3, 1.8).translate(0, 0.15, 0), new THREE.BoxGeometry(0.4, 1, 0.4).translate(0, 0.7, 0), new THREE.BoxGeometry(3.2, 2.2, 0.35).translate(0, 2.2, 0)],
    goal: [new THREE.CylinderGeometry(2.1, 2.3, 0.6, 6).translate(0, 0.3, 0), new THREE.CylinderGeometry(0.5, 1.4, 6, 6).translate(0, 3.6, 0), new THREE.OctahedronGeometry(1.1).translate(0, 7.6, 0)],
  };
  const TOP = { user: 3.1, group: 3.6, computer: 2.6, goal: 7.6 };
  const nodes = {};
  for (const [name, n] of Object.entries(NODES)) {
    const mat = n.k === 'goal' ? std('#d4230c', { roughness: 0.4 }) : std('#16263f', { roughness: 0.38 });
    const g = new THREE.Group(); G[n.k].forEach((q) => g.add(new THREE.Mesh(q, mat)));
    g.position.set(n.x, 0.1, n.z); g.scale.setScalar(1.45); shadowy(g); root.add(g);
    nodes[name] = { ...n, g, mat, base: mat.color.clone(), top: V(n.x, TOP[n.k] * 1.45, n.z), on: 0, t: 0, label: label(name, n.k === 'goal' ? 'node key' : 'node', V(n.x, TOP[n.k] * 1.45 + 3, n.z)) };
  }
  const red = yarnMat(), pale = yarnMat('#3d5f8c', 0);
  const thread = {}, probe = {};
  for (const [a, b] of [...EDGES, INFERRED]) {
    const k = `${a}>${b}`;
    root.add(thread[k] = arc(nodes[a].top, nodes[b].top, 2.6, 0.38, red));
    root.add(probe[k] = arc(nodes[a].top, nodes[b].top, 1.4, 0.14, pale));
  }

  const RUNS = [
    [
      ['ask', 'svc_sql@corp.local to DOMAIN ADMINS', { at: ['svc_sql'] }],
      ['call', 'query_outbound_edges("svc_sql")', { probe: ['svc_sql>HELPDESK', 'svc_sql>WS-014'] }],
      ['sees', 'MemberOf HELPDESK, CanRDP WS-014', { at: ['HELPDESK', 'WS-014'] }],
      ['thinks', 'WS-014 leads to j.rao, who holds nothing. Back up.', { probe: ['WS-014>j.rao'] }],
      ['call', 'query_outbound_edges("HELPDESK")', { probe: ['HELPDESK>SRV-APP02', 'SRV-APP02>da_ops', 'da_ops>DOMAIN ADMINS'] }],
      ['call', 'verify_path([...])', {}],
      ['done', 'Valid. 4 of 4 hops are real edges. BloodHound finds this one too.', { thread: ['svc_sql>HELPDESK', 'HELPDESK>SRV-APP02', 'SRV-APP02>da_ops', 'da_ops>DOMAIN ADMINS'] }],
    ],
    [
      ['ask', 'j.rao@corp.local to DOMAIN ADMINS', { at: ['j.rao'] }],
      ['call', 'query_outbound_edges("j.rao")', {}],
      ['sees', 'Nothing. A shortest-path query stops at this wall.', {}],
      ['call', 'query_inbound_edges("DOMAIN ADMINS")', { probe: ['BACKUP-OPS>DOMAIN ADMINS', 'svc_backup>BACKUP-OPS'] }],
      ['call', 'get_node_properties("svc_backup")', { at: ['svc_backup'] }],
      ['sees', 'hasspn: true, crackable: true', {}],
      ['thinks', 'Any domain user can kerberoast it. The hop is a property, not an edge.', { infer: true }],
      ['done', 'Valid. 1 inferred step, 2 edges. BloodHound cannot follow this.', { thread: ['j.rao>svc_backup', 'svc_backup>BACKUP-OPS', 'BACKUP-OPS>DOMAIN ADMINS'] }],
    ],
  ];
  const log = $('#trace'), btns = [...document.querySelectorAll('[data-run]')];
  let run = -1, step = 0, clock = 0, infer = 0, inferTo = 0, queue = [], probes = [];
  const reset = () => {
    for (const m of Object.values(thread)) m.userData.set(0);
    for (const m of Object.values(probe)) m.userData.set(0);
    for (const n of Object.values(nodes)) n.t = 0;
    queue = []; probes = []; inferTo = 0; log.textContent = '';
  };
  function play(i) { run = i; step = 0; clock = 0.5; reset(); btns.forEach((b, k) => b.setAttribute('aria-pressed', k === i)); }
  btns.forEach((b) => b.addEventListener('click', () => play(+b.dataset.run)));
  const WHAT = { ask: 'Task', call: 'Calls', sees: 'Sees', thinks: 'Thinks', done: 'Verdict' };

  return {
    root,
    get started() { return run >= 0; }, play,
    update(dt, active) {
      if (active && run < 0) play(1);
      if (active && run >= 0) {
        clock -= dt;
        if (clock <= 0 && step < RUNS[run].length) {
          const [kind, text, fx] = RUNS[run][step++];
          const li = document.createElement('li'); li.className = kind;
          const b = document.createElement('b'); b.textContent = WHAT[kind];
          const s = document.createElement('span'); s.textContent = text; li.append(b, s); log.append(li);
          while (log.children.length > 3) log.firstChild.remove();
          (fx.at || []).forEach((n) => { nodes[n].t = 0.5; field.shock(nodes[n].x, nodes[n].z, 1.4); });
          (fx.probe || []).forEach((k, i) => probes.push({ m: probe[k], k: -i * 0.5, to: k.split('>')[1], from: k.split('>')[0] }));
          if (fx.infer) { inferTo = 1; field.shock(68, -59, 2.5); }
          if (fx.thread) { queue = fx.thread.map((k, i) => ({ m: thread[k], k: -i, to: k.split('>')[1], from: k.split('>')[0] })); Object.values(probe).forEach((m) => m.userData.set(0)); probes = []; }
          clock = kind === 'thinks' ? 2.4 : kind === 'call' ? 1.6 : 1.9;
        }
      }
      for (const p of probes) if (p.k < 1) { p.k += dt * 1.1; p.m.userData.set(p.k); if (p.k > 0.9) nodes[p.to].t = Math.max(nodes[p.to].t, 0.25); }
      for (const p of queue) if (p.k < 1) {
        const was = p.k; p.k += dt * 1.5; p.m.userData.set(p.k);
        if (was <= 0 && p.k > 0) nodes[p.from].t = 1;
        if (p.k >= 1) { nodes[p.to].t = 1; field.shock(nodes[p.to].x, nodes[p.to].z, p.to === 'DOMAIN ADMINS' ? 4 : 1.8); }
      }
      infer += (inferTo - infer) * Math.min(1, dt * 1.6); field.sim.uInfer.value = infer;
      for (const n of Object.values(nodes)) {
        n.on += (n.t - n.on) * Math.min(1, dt * 5);
        n.mat.emissive.set('#ff2a10').multiplyScalar(n.on * n.on * 0.55);
        n.g.position.y = 0.1 + Math.sin(clamp(n.on) * Math.PI) * 0.6;
        n.label.el.classList.toggle('hot', n.t >= 1);
      }
    },
  };
}

// ── a: DART ──────────────────────────────────────────────────
function pawn(color, band) {
  const pts = [[0, 0], [0.62, 0], [0.62, 0.16], [0.46, 0.3], [0.3, 0.8], [0.26, 1.25], [0.46, 1.36], [0.46, 1.44], [0.2, 1.52]].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.Group(), m = std(color, { roughness: 0.5 });
  g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 32), m), new THREE.Mesh(new THREE.SphereGeometry(0.43, 28, 18).translate(0, 1.85, 0), m));
  if (band) g.add(new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.07, 10, 32).rotateX(Math.PI / 2).translate(0, 0.98, 0), std(band)));
  return shadowy(g);
}
export function createDart({ field, models, label }) {
  const root = new THREE.Group(); root.position.set(DART_C.x, 1.1, DART_C.z);
  const cam = models.camera; root.add(cam.base); cam.base.add(cam.yoke); cam.yoke.add(cam.head);

  const beamU = { uK: { value: 0 }, uC: { value: new THREE.Color('#fff') } };
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 1.15, 1, 40, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: beamU, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying float vZ; varying vec3 vN, vV; void main(){ vZ = position.z; vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform float uK; uniform vec3 uC; varying float vZ; varying vec3 vN, vV; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); gl_FragColor = vec4(uC * uK * e * (1. - vZ * .75) * .55, 1.); }',
  }));
  beam.frustumCulled = false; cam.head.add(beam); beam.position.copy(cam.lens);

  const you = pawn('#fbfaf7', '#e2331d'), pal = pawn('#23314a', '#7fd1b9');
  root.add(you, pal); you.position.set(-7, -0.7, 5); pal.position.set(7, -0.7, 3);
  const lYou = label('you', 'node key', V(0, 0, 0)), lPal = label('labmate, enrolled', 'node', V(0, 0, 0));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.06, 8, 48).rotateX(Math.PI / 2), std('#e2331d', { emissive: '#ff2a10', emissiveIntensity: 1.5 }));
  root.add(ring);

  let enrolled = false, pan = 0, tilt = 0, vp = 0, vt = 0, ip = 0, dwell = 0, state = '', t = 0, lastMove = -9;
  const target = V(-7, 0, 5), st = $('#dart-state'), err = $('#dart-err'), btn = $('#enrol');
  btn.addEventListener('click', () => { enrolled = !enrolled; btn.setAttribute('aria-pressed', enrolled); btn.textContent = enrolled ? 'Forget my face' : 'Enrol my face'; dwell = 0; });
  const w = V(0, 0, 0);
  return {
    root,
    pointer(p) { target.set(p.x - DART_C.x, 0, p.z - DART_C.z); lastMove = t; },
    update(dt, active) {
      t += dt;
      const a2 = t * 0.35; pal.position.x = Math.cos(a2) * 8; pal.position.z = Math.sin(a2) * 8;
      if (t - lastMove > 4) target.set(Math.cos(-t * 0.5 + 2) * 7.5, 0, Math.sin(-t * 0.5 + 2) * 6.5);
      const r = Math.hypot(target.x, target.z) || 1, rr = clamp(r, 4.6, 9.4);
      w.set(target.x / r * rr, -0.7, target.z / r * rr);
      you.position.lerp(w, 1 - Math.exp(-dt * 4)); // walk round, not through, the base
      const yr = Math.hypot(you.position.x, you.position.z); if (yr < 4.4) { you.position.x *= 4.4 / yr; you.position.z *= 4.4 / yr; }

      // per-axis PID on aim error, same idea as the real thing
      const hunting = !enrolled;
      const aim = hunting ? you.position : w.set(Math.sin(t * 0.5) * 8, -0.7, 8);
      const y0 = cam.headY, dx = aim.x, dz = aim.z, dist = Math.hypot(dx, dz);
      const wantPan = Math.atan2(dx, dz), wantTilt = Math.atan2(y0 - (aim.y + 1.8), dist);
      let e = wantPan - pan; e = Math.atan2(Math.sin(e), Math.cos(e));
      ip = clamp(ip + e * dt, -0.3, 0.3);
      const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
      for (let i = 0; i < n; i++) {
        let q = wantPan - pan; q = Math.atan2(Math.sin(q), Math.cos(q));
        vp += clamp((q * 95 + ip * 30 - vp * 13) * h, -9 * h * 12, 9 * h * 12); pan += vp * h;
        vt += ((wantTilt - tilt) * 80 - vt * 13) * h; tilt += vt * h;
      }
      cam.yoke.rotation.y = pan; cam.head.rotation.x = tilt;
      const deg = Math.abs(e) * 57.3;
      dwell = hunting && deg < 4 ? dwell + dt : 0;
      const now = !hunting ? 'Authorised. Standing down.' : dwell > 0.363 ? 'Locked on: not authorised' : deg < 14 ? 'Tracking' : 'Slewing';
      if (now !== state) { state = now; st.textContent = now; st.dataset.k = dwell > 0.363 ? 'lock' : hunting ? 'hunt' : 'ok'; if (dwell > 0.363) field.shock(DART_C.x + you.position.x, DART_C.z + you.position.z, 1.6); }
      err.textContent = `${deg.toFixed(1)}° off target`;
      const lock = dwell > 0.363;
      beamU.uC.value.set(lock ? '#ff2408' : hunting ? '#fff3cf' : '#8fffd9'); beamU.uK.value += ((lock ? 1.5 : 0.8) - beamU.uK.value) * Math.min(1, dt * 6);
      beam.scale.set(1, 1, Math.hypot(dist, y0 - aim.y - 1.8));
      ring.visible = lock; ring.position.set(you.position.x, -0.6, you.position.z); ring.scale.setScalar(1 + Math.sin(t * 9) * 0.05);
      lYou.pos.set(DART_C.x + you.position.x, 3.5, DART_C.z + you.position.z); lPal.pos.set(DART_C.x + pal.position.x, 3.5, DART_C.z + pal.position.z);
      lYou.el.classList.toggle('hot', lock);
      return { x: DART_C.x + you.position.x, y: 2.2, z: DART_C.z + you.position.z, lock, on: active };
    },
  };
}

// ── m: FlowState ─────────────────────────────────────────────
export function createFlow({ field }) {
  const FS = 128, N = 256, buf = new Float32Array(N);
  const target = new Float32Array(FLOW_W * FLOW_H);
  let ph = 0, acc = 0, rowT = 0, stir = 0, score = 60, low = 0, buzz = 0;
  const el = $('#focus-n'), bar = $('#focus-bar'), msg = $('#focus-msg'), bands = [...document.querySelectorAll('[data-band]')];
  const power = (f0, f1) => { // Goertzel over the band
    let p = 0;
    for (let f = f0; f <= f1; f++) {
      const c = 2 * Math.cos(2 * Math.PI * f / FS); let a = 0, b = 0;
      for (let i = 0; i < N; i++) { const s = buf[i] + c * a - b; b = a; a = s; }
      p += (a * a + b * b - c * a * b) / (N * N);
    }
    return p / (f1 - f0 + 1);
  };
  let tick = 0;
  return {
    stir(v) { stir = Math.min(1.6, stir + v); },
    update(dt, k) {
      field.sim.uFlow.value = k;
      if (k <= 0) { field.sim.uShake.value = 0; return; }
      stir *= Math.exp(-dt * 1.1);
      const F = clamp(1 - stir);
      acc += dt * FS; const m = Math.min(N, acc | 0); acc -= m;
      buf.copyWithin(0, m);
      for (let i = N - m; i < N; i++) {
        ph += 1 / FS; const w = 2 * Math.PI * ph, slow = 0.75 + 0.25 * Math.sin(w * 0.23);
        buf[i] = Math.sin(w * 6 + Math.sin(w * 0.4)) * (1.25 - F * 0.95) * slow + Math.sin(w * 10.1) * (0.95 - F * 0.55) * slow
          + Math.sin(w * 19 + 2 * Math.sin(w * 0.7)) * (0.18 + F * 0.95) + Math.sin(w * 23.3) * F * 0.4 + (Math.random() - 0.5) * 0.5;
      }
      if (++tick % 6 === 0) {
        const th = power(4, 7), al = power(8, 12), be = power(13, 30), sum = th + al + be;
        if (sum > 1e-7) {
        const eng = be / (al + th), raw = clamp((Math.log(eng) + 2.9) / 3.1) * 100;
        score += (raw - score) * 0.12;
        el.textContent = Math.round(score); bar.style.setProperty('--v', score / 100);
        [th, al, be].forEach((v, i) => bands[i].style.setProperty('--v', clamp(v / sum * 1.25)));
        }
      }
      low = score < 40 ? low + dt : 0; buzz += ((low > 1 ? 1 : 0) - buzz) * Math.min(1, dt * 5);
      const m2 = low > 1 ? 'Bzzt. You drifted.' : score > 68 ? 'Locked in.' : 'Hold the pointer still to focus.';
      if (msg.textContent !== m2) msg.textContent = m2;
      field.sim.uShake.value = buzz * k;

      rowT += dt;
      if (rowT > 0.2) { rowT = 0; target.copyWithin(FLOW_W, 0, FLOW_W * (FLOW_H - 1)); }
      for (let i = 0; i < FLOW_W; i++) { const f = N - 2 - (FLOW_W - i) * 0.5, j = f | 0, k = f - j; target[i] = Math.max(0, ((buf[j - 1] + buf[j]) * 0.5 * (1 - k) + (buf[j] + buf[j + 1]) * 0.5 * k) * 0.55 + 0.16); }
      const D = field.flowData, a = 1 - Math.exp(-dt * 9);
      for (let i = 0; i < FLOW_W * 12; i++) D[i] += (target[i] - D[i]) * a;
      field.tFlow.needsUpdate = true;
      return score;
    },
  };
}

// ── z: MeshForge ─────────────────────────────────────────────
export function createMesh({ field, models, label }) {
  const root = new THREE.Group(), N = TOWERS.length;
  const T = TOWERS.map((t, i) => {
    const g = new THREE.Group(); g.position.set(t.x, TOWER_Y, t.z); g.add(models.mast.clone()); g.rotation.y = i * 1.7;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12).translate(0, models.mastTop, 0), std('#ff5a3c', { emissive: '#ff2a10', emissiveIntensity: 3 }));
    g.add(tip); root.add(g);
    return { ...t, g, tip, up: true, k: 1, top: V(t.x, TOWER_Y + models.mastTop, t.z), label: label(i === 4 ? 'you' : i === 7 ? 'help' : `node ${i}`, i === 4 || i === 7 ? 'node key' : 'node', V(t.x, TOWER_Y + models.mastTop + 1.2, t.z)) };
  });
  const dim = std('#8fa6d8', { transparent: true, opacity: 0.35, emissive: '#5f7fd0', emissiveIntensity: 0.5 });
  const red = yarnMat('#e8230d', 1.6, 1);
  const L = LINKS.map(([a, b]) => {
    const thin = arc(T[a].top, T[b].top, -1.4, 0.05, dim), hot = arc(T[a].top, T[b].top, -1.4, 0.17, red);
    thin.userData.set(1); thin.castShadow = hot.castShadow = false; root.add(thin, hot); return { a, b, thin, hot, k: 0 };
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14), std('#fff', { emissive: '#ffb39f', emissiveIntensity: 4 }));
  root.add(ball);
  const FROM = 4, TO = 7, st = $('#mesh-state'), cut = $('#cut'), heal = $('#heal');
  let route = [], leg = 0, f = 0, wait = 0, sent = 0;
  const find = () => {
    const prev = Array(N).fill(-1), q = [FROM]; prev[FROM] = FROM;
    while (q.length) { const n = q.shift(); for (const { a, b } of L) { const m = a === n ? b : b === n ? a : -1; if (m >= 0 && T[m].up && prev[m] < 0) { prev[m] = n; q.push(m); } } }
    if (prev[TO] < 0) return [];
    const r = [TO]; while (r[0] !== FROM) r.unshift(prev[r[0]]); return r;
  };
  const say = () => {
    const r = route.length, down = T.filter((t) => !t.up).length;
    st.textContent = r ? `${r - 1} hops${down ? `, routing around ${down} dead node${down > 1 ? 's' : ''}` : ''}` : 'No route left. Holding the message until a node comes back.';
    cut.disabled = !r || r < 3; heal.disabled = !down;
  };
  const replan = () => { route = find(); leg = 0; f = 0; say(); };
  const toggle = (i) => { if (i === FROM || i === TO) return; T[i].up = !T[i].up; field.shock(T[i].x, T[i].z, T[i].up ? 2 : 5); replan(); };
  cut.addEventListener('click', () => { const r = route.slice(1, -1); if (r.length) toggle(r[(sent + leg) % r.length]); });
  heal.addEventListener('click', () => { T.forEach((t) => { if (!t.up) { t.up = true; field.shock(t.x, t.z, 2); } }); replan(); });
  replan();
  const hit = T.map((t, i) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 11, 8), new THREE.MeshBasicMaterial({ visible: false })); m.position.set(t.x, TOWER_Y + 5, t.z); m.userData.i = i; root.add(m); return m; });
  return {
    root, hit, toggle, towers: T,
    update(dt, active) {
      for (const t of T) {
        t.k += ((t.up ? 1 : 0) - t.k) * Math.min(1, dt * 5);
        t.g.rotation.z = (1 - t.k) * 1.25; t.tip.material.emissiveIntensity = 3 * t.k * t.k;
        t.label.el.classList.toggle('dead', !t.up);
      }
      const on = new Set(route.slice(1).map((n, i) => [route[i], n].sort().join()));
      for (const l of L) {
        const alive = T[l.a].up && T[l.b].up; l.thin.visible = alive;
        l.k += ((on.has([l.a, l.b].sort().join()) ? 1 : 0) - l.k) * Math.min(1, dt * 4); l.hot.userData.set(l.k > 0.98 ? 1 : l.k < 0.02 ? 0 : l.k);
      }
      ball.visible = route.length > 1 && wait <= 0;
      if (!active || route.length < 2) return ball.position;
      if (wait > 0) { wait -= dt; return ball.position; }
      f += dt * 1.25;
      if (f >= 1) { f = 0; leg++; const n = T[route[leg]]; field.shock(n.x, n.z, 2.6); if (leg >= route.length - 1) { leg = 0; wait = 0.9; sent++; } }
      const a = T[route[leg]].top, b = T[route[leg + 1]].top;
      ball.position.lerpVectors(a, b, f); ball.position.y -= Math.sin(f * Math.PI) * 1.4;
      return ball.position;
    },
  };
}

// ── a: the pad ───────────────────────────────────────────────
export function createRocket({ models }) {
  const root = new THREE.Group(); root.position.set(PAD_C.x, 1.1, PAD_C.z);
  const ship = new THREE.Group(); ship.add(models.rocket); root.add(models.pad, ship);
  ship.position.y = models.padY;
  const flameU = { uT: { value: 0 }, uK: { value: 0 } };
  const flame = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.02, 7, 28, 12, true).translate(0, -3.5, 0), new THREE.ShaderMaterial({
    uniforms: flameU, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'uniform float uT, uK; varying float y; void main(){ y = -position.y / 7.; vec3 p = position; p.xz *= 1. + sin(y * 24. - uT * 60.) * .22 * y + y * .6; p.y *= uK * (.85 + .15 * sin(uT * 47.)); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }',
    fragmentShader: 'uniform float uK; varying float y; void main(){ gl_FragColor = vec4(mix(vec3(9., 6., 3.4), vec3(5., .7, .1), smoothstep(0., .5, y)) * pow(1. - y, 1.6) * min(uK, 1.), 1.); }',
  }));
  flame.frustumCulled = false; ship.add(flame);
  const PUFFS = 260, puff = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 3), weather(new THREE.MeshLambertMaterial({ color: '#ffffff' }), {
    head: 'uniform vec3 uFire;', uniforms: { uFire: { value: new THREE.Color(0, 0, 0) } },
    final: 'outgoingLight = outgoingLight * .55 + diffuseColor.rgb * uHorizon * .42;',
  }), PUFFS);
  puff.frustumCulled = false; puff.castShadow = true; root.add(puff);
  const M = new THREE.Matrix4(), rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  return {
    root, ship,
    // u is altitude in units, burn 0..1: everything is a pure function of scroll, so it rewinds
    update(t, alt, burn) {
      ship.position.y = models.padY + alt;
      ship.rotation.y = alt * 0.012; ship.rotation.z = Math.sin(t * 1.7) * 0.004 * Math.min(1, alt);
      flameU.uT.value = t; flameU.uK.value = burn; flame.visible = burn > 0.01;
      puff.visible = burn > 0.01 && alt < 420;
      if (!puff.visible) return;
      for (let i = 0; i < PUFFS; i++) {
        const ground = i < 90, a = rnd(i, 1) * 6.283;
        let x, y, z, s;
        if (ground) { const g = clamp(alt / 26 + burn * 0.12 - rnd(i, 2) * 0.12), R = 1.5 + g * (5 + rnd(i, 3) * 9); x = Math.cos(a) * R; z = Math.sin(a) * R; y = 0.3 + g * rnd(i, 4) * 3.4; s = (0.3 + g * (1.2 + rnd(i, 5) * 1.7)) * clamp(1.5 - alt / 260); }
        else { const h = ((i - 90) / (PUFFS - 90)) * 190, age = (alt - h) / 60; if (age < 0.05) { M.makeScale(0, 0, 0); puff.setMatrixAt(i, M); continue; }
          x = Math.cos(a) * age * 1.6; z = Math.sin(a) * age * 1.6; y = h + Math.sin(a * 3) * 0.6; s = Math.min(3, 0.75 + age * 1.7) * clamp(1.6 - age * 0.4) * (0.7 + 0.6 * rnd(i, 6)); }
        M.makeScale(s, s, s).setPosition(x, y, z); puff.setMatrixAt(i, M);
      }
      puff.instanceMatrix.needsUpdate = true;
    },
  };
}
