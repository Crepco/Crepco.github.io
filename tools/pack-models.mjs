// node tools/pack-models.mjs  ->  assets/landmarks.bin
// Turns the CAD export (mm, Z up) into quantised geometry in scene units, Y up.
import fs from 'node:fs';
const glb = fs.readFileSync(new URL('./landmarks.glb', import.meta.url));
const jl = glb.readUInt32LE(12), J = JSON.parse(glb.subarray(20, 20 + jl)), bin = glb.subarray(20 + jl + 8);
const get = (i) => {
  const a = J.accessors[i], v = J.bufferViews[a.bufferView], n = a.count * { SCALAR: 1, VEC3: 3 }[a.type];
  const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType], o = (v.byteOffset || 0) + (a.byteOffset || 0);
  if (v.byteStride && v.byteStride !== T.BYTES_PER_ELEMENT * 3) throw Error('interleaved');
  return new T(new Uint8Array(bin.subarray(o, o + n * T.BYTES_PER_ELEMENT)).buffer);
};
const SCALE = { cam: 0.028, mast: 0.015, rocket: 0.0171, pad: 0.0171 };
const MAT = { white: 'white', dark: 'dark', steel: 'metal', glass: 'glass', red: 'red', solar: 'panel', board: 'board' };
const parts = [], chunks = []; let at = 0;
const push = (arr) => { while (at % 4) { chunks.push(Buffer.alloc(1)); at++; } const o = at, b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); chunks.push(b); at += b.length; return o; };
for (const node of J.nodes) {
  if (node.mesh == null) continue;
  const [group, colour] = node.name.replace(/\.stl$/, '').split('__');
  if (group === 'mast' && colour === 'glass') continue; // leave the window open: the board shows
  const s = SCALE[group.split('_')[0]];
  for (const pr of J.meshes[node.mesh].primitives) {
    const P = get(pr.attributes.POSITION), N = get(pr.attributes.NORMAL), n = P.length / 3;
    const I = pr.indices != null ? get(pr.indices) : Uint32Array.from({ length: n }, (_, i) => i);
    let m = 0; for (const x of P) m = Math.max(m, Math.abs(x)); const q = (m * s) / 32767;
    // weld what quantises to the same vertex
    const map = new Map(), pos = [], nor = [], idx = [];
    for (const i of I) {
      const p = [P[i * 3], P[i * 3 + 2], -P[i * 3 + 1]].map((x) => Math.round((x * s) / q));
      const o = [N[i * 3], N[i * 3 + 2], -N[i * 3 + 1]].map((x) => Math.round(x * 127));
      const k = p + '|' + o; let v = map.get(k);
      if (v === undefined) { v = map.size; map.set(k, v); pos.push(...p); nor.push(...o); }
      idx.push(v);
    }
    const wide = map.size > 65535;
    parts.push({ group, mat: MAT[colour], verts: map.size, count: idx.length, scale: q, wide,
      pos: push(Int16Array.from(pos)), nor: push(Int8Array.from(nor)), idx: push(wide ? Uint32Array.from(idx) : Uint16Array.from(idx)) });
  }
}
const info = { cam: { headY: 205 * 0.028, lens: [0, 0, 41 * 0.028] }, mast: { top: 600 * 0.015 }, rocket: { padY: 56 * 0.0171 } };
let head = JSON.stringify({ info, parts }); while ((4 + Buffer.byteLength(head)) % 4) head += ' ';
const len = Buffer.alloc(4); len.writeUInt32LE(Buffer.byteLength(head));
fs.writeFileSync(new URL('../assets/landmarks.bin', import.meta.url), Buffer.concat([len, Buffer.from(head), ...chunks]));
console.log(parts.length, 'parts', parts.reduce((a, p) => a + p.count / 3, 0), 'triangles', at, 'bytes');
