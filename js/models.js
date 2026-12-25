// Landmarks modelled in CAD, packed by tools/pack-models.mjs into one small binary.
import * as THREE from 'three';
import { MATS } from './chambers.js';

export async function loadModels(url) {
  const buf = await (await fetch(url)).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const at = 4 + n;
  const G = {};
  for (const p of meta.parts) {
    const g = new THREE.BufferGeometry();
    const q = new Int16Array(buf, at + p.pos, p.verts * 3), pos = new Float32Array(p.verts * 3);
    for (let i = 0; i < pos.length; i++) pos[i] = q[i] * p.scale;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, at + p.nor, p.verts * 3), 3, true));
    g.setIndex(new THREE.BufferAttribute(p.wide ? new Uint32Array(buf, at + p.idx, p.count) : new Uint16Array(buf, at + p.idx, p.count), 1));
    const m = new THREE.Mesh(g, MATS[p.mat] || MATS.white); m.castShadow = m.receiveShadow = true;
    (G[p.group] ||= new THREE.Group()).add(m);
  }
  const { cam, mast, rocket } = meta.info;
  // the tilt axis is lifted out so the head can nod about its own origin
  G.cam_head.children.forEach((m) => m.geometry.translate(0, -cam.headY, 0));
  const head = new THREE.Group(); head.add(...[...G.cam_head.children]); head.position.y = cam.headY;
  return {
    camera: { base: G.cam_base, yoke: G.cam_yoke, head, headY: cam.headY, lens: new THREE.Vector3(...cam.lens) },
    mast: G.mast, mastTop: mast.top, rocket: G.rocket, pad: G.pad, padY: rocket.padY,
  };
}
