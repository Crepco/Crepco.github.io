// Where everything stands. World units; +x is along the word, -z is "up the page".
import { buildPath } from './path.js';

export const path = buildPath(0.25);
export const CORRIDOR = 3;

export const GRID = { x0: -96, z0: -118, w: 440, h: 156 };

const S = (x, y, a, b) => path.nearest(x, -y, a, b);
// arc lengths where the clew waits in each chapter
export const STOPS = {
  hero: S(-44, 2, 0, 40),
  ariadne: S(28, 39.5, 200, 330),
  dart: S(46 + 21, 0, 330, 520),
  flow: S(143, 38, 560, 800),
  mesh: S(218, 19, 780, 960),
  bench: S(236 + 21, 0, 960, 1180),
  end: path.length - 1,
};

export const DART_C = { x: 71.5, z: -19 };
export const PAD_C = { x: 261.5, z: -19 };

// A toy domain. Same names, edges and answers the agent replay has always used.
export const NODES = {
  svc_sql: { x: 34, z: -66, k: 'user' },
  HELPDESK: { x: 48, z: -82, k: 'group' },
  'WS-014': { x: 47, z: -55, k: 'computer' },
  'j.rao': { x: 61, z: -53, k: 'user' },
  'SRV-APP02': { x: 65, z: -88, k: 'computer' },
  da_ops: { x: 82, z: -84, k: 'user' },
  svc_backup: { x: 74, z: -66, k: 'user' },
  'BACKUP-OPS': { x: 87, z: -58, k: 'group' },
  'DOMAIN ADMINS': { x: 99, z: -72, k: 'goal' },
};
for (const n of Object.values(NODES)) n.x = 66 + (n.x - 66) * 0.86;
export const EDGES = [
  ['svc_sql', 'HELPDESK'], ['svc_sql', 'WS-014'], ['WS-014', 'j.rao'],
  ['HELPDESK', 'SRV-APP02'], ['SRV-APP02', 'da_ops'], ['da_ops', 'DOMAIN ADMINS'],
  ['svc_backup', 'BACKUP-OPS'], ['BACKUP-OPS', 'DOMAIN ADMINS'],
];
export const INFERRED = ['j.rao', 'svc_backup'];

export const FLOW_ZONE = { x0: 103, x1: 188, z0: -112, z1: -44 };

export const TOWERS = [
  { x: 194, z: -56 }, { x: 212, z: -72 }, { x: 214, z: -25.5 }, { x: 233, z: -54 },
  { x: 194, z: -26 }, { x: 226, z: -8 }, { x: 208, z: 15 }, { x: 250, z: -62 }, { x: 246, z: 9 },
];
export const LINKS = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 2], [2, 3], [2, 5], [4, 2], [4, 6], [5, 6], [3, 7], [5, 8], [6, 8], [3, 5]];
export const TOWER_Y = 7;

// one block in 68,640 is a different colour
export const ODD = { x: 158, z: -74 };
