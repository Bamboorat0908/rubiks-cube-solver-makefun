// Rubik's Cube solver: Kociemba two-phase algorithm (public algorithm; see Herbert Kociemba's
// Cube Explorer / Chen Shuang's min2phase) implemented from scratch in TypeScript.
// The six basic face-turn cubie tables below are the standard ones published with
// cubejs 1.3.2 (MIT, Copyright (c) 2013-2017 Petri Lehtinen, Copyright (c) 2018
// Ludovic Fernandez); everything else in this file is original code written for
// this entry. See NOTICE.
// - Phase 1 brings the cube into the subgroup G1 = <U, D, R2, L2, F2, B2> (twist = flip = slice solved).
// - Phase 2 solves within G1 using only the 10 G1 moves.
// - Coordinates and pruning tables are generated at startup by deterministic BFS, so the
//   repository ships source only. Search budgets are node counts, never the wall clock:
//   two runs of this program on the same input write byte-identical outputs.
// - Each cube is attacked from 6 variants (3 whole-cube orientations x {cube, inverse cube});
//   the shortest solution found wins, then improvement passes try to shorten it further
//   under a fixed total node budget.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------------------
// Cubie model. Corners: URF UFL ULB UBR DFR DLF DBL DRB (0..7).
// Edges: UR UF UL UB DR DF DL DB FR FL BL BR (0..11).
// A cubie cube's cp[i] is the corner now at position i, co[i] its twist;
// ep[i] / eo[i] the same for edges. Move m in 0..17: face = m / 3 (U R F D L B),
// power = m % 3 (0 quarter CW, 1 half, 2 quarter CCW).
// The six basic turns below are the standard face turns (the same cubie tables
// the kit's checker uses; cubejs-derived, MIT).
// ---------------------------------------------------------------------------

type Cubie = { cp: number[]; co: number[]; ep: number[]; eo: number[] };

const BASIC: Cubie[] = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];

function mul(a: Cubie, b: Cubie): Cubie {
  const cp = new Array<number>(8), co = new Array<number>(8);
  const ep = new Array<number>(12), eo = new Array<number>(12);
  for (let i = 0; i < 8; i++) { const f = b.cp[i]; cp[i] = a.cp[f]; co[i] = (a.co[f] + b.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { const f = b.ep[i]; ep[i] = a.ep[f]; eo[i] = (a.eo[f] + b.eo[i]) % 2; }
  return { cp, co, ep, eo };
}

function identity(): Cubie {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}

/** The 18 moves as cubie cubes: MOVES[face * 3 + power]. */
const MOVES: Cubie[] = (() => {
  const out: Cubie[] = [];
  for (let f = 0; f < 6; f++) {
    let cur = identity();
    for (let p = 0; p < 3; p++) { cur = mul(cur, BASIC[f]); out.push(cur); }
  }
  return out;
})();

function inverseCube(c: Cubie): Cubie {
  const cp = new Array<number>(8), co = new Array<number>(8);
  const ep = new Array<number>(12), eo = new Array<number>(12);
  for (let i = 0; i < 8; i++) { cp[c.cp[i]] = i; co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { ep[c.ep[i]] = i; eo[c.ep[i]] = c.eo[i]; }
  return { cp, co, ep, eo };
}

// Facelet parsing (Kociemba order U, R, F, D, L, B; the kit checker's tables).
const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

function fromFacelets(s: string): Cubie | null {
  if (s.length !== 54) return null;
  const cp = new Array<number>(8), co = new Array<number>(8);
  const ep = new Array<number>(12), eo = new Array<number>(12);
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    for (; ori < 3; ori++) { const ch = s[CORNER_FACELET[i][ori]]; if (ch === 'U' || ch === 'D') break; }
    if (ori === 3) return null;
    const c1 = s[CORNER_FACELET[i][ori]];
    const c2 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const c3 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const want = c1 + c2 + c3;
    const idx = CORNER_COLOR.indexOf(want);
    if (idx < 0) return null;
    cp[i] = idx; co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const c1 = s[EDGE_FACELET[i][0]], c2 = s[EDGE_FACELET[i][1]];
    let idx = EDGE_COLOR.indexOf(c1 + c2);
    if (idx >= 0) { ep[i] = idx; eo[i] = 0; continue; }
    idx = EDGE_COLOR.indexOf(c2 + c1);
    if (idx < 0) return null;
    ep[i] = idx; eo[i] = 1;
  }
  return { cp, co, ep, eo };
}

function toFacelets(c: Cubie): string {
  const out = new Array<string>(54);
  const FACES = 'URFDLB';
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  return out.join('');
}

// ---------------------------------------------------------------------------
// Coordinates
// ---------------------------------------------------------------------------

function twistCoord(c: Cubie): number { let r = 0; for (let i = 0; i < 7; i++) r = r * 3 + c.co[i]; return r; }
function flipCoord(c: Cubie): number { let r = 0; for (let i = 0; i < 11; i++) r = r * 2 + c.eo[i]; return r; }

const BINOM: number[][] = (() => {
  const b: number[][] = [];
  for (let n = 0; n <= 12; n++) { b.push(new Array<number>(13).fill(0)); b[n][0] = 1; b[n][n] = 1; for (let k = 1; k < n; k++) b[n][k] = b[n - 1][k - 1] + b[n - 1][k]; }
  return b;
})();
function binom(n: number, k: number): number { return k < 0 || k > n || n < 0 ? 0 : BINOM[n][k]; }

/** Combination coordinate (0..494) of the positions of the 4 slice edges (FR FL BL BR = 8..11). */
function sliceCoord(c: Cubie): number {
  let r = 0, k = 0;
  for (let p = 0; p < 12; p++) if (c.ep[p] >= 8) { k++; r += binom(p, k); }
  return r;
}

function permRank(p: number[]): number {
  const n = p.length;
  let r = 0;
  for (let i = 0; i < n - 1; i++) {
    let s = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) s++;
    r = r * (n - i) + s;
  }
  return r;
}
function cornerPermCoord(c: Cubie): number { return permRank(c.cp); }
function edgePermCoord(c: Cubie): number { return permRank(c.ep.slice(0, 8)); }
/** Permutation of the 4 slice edges inside the slice positions (0..23); valid when they are home. */
function slicePermCoord(c: Cubie): number {
  const vals: number[] = [];
  for (let p = 0; p < 12; p++) if (c.ep[p] >= 8) vals.push(c.ep[p] - 8);
  return permRank(vals);
}

function permUnrank(rank: number, n: number): number[] {
  const elems: number[] = [];
  for (let i = 0; i < n; i++) elems.push(i);
  const out = new Array<number>(n);
  for (let i = n - 1; i >= 0; i--) {
    const f = fact(i);
    const idx = (rank / f) | 0;
    rank -= idx * f;
    out[n - 1 - i] = elems.splice(idx, 1)[0];
  }
  return out;
}
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function fact(n: number): number { return FACT[n]; }

/** A representative cubie cube for each coordinate value, used to build move tables. */
function cubeForTwist(t: number): Cubie {
  const c = identity();
  for (let i = 6; i >= 0; i--) { c.co[i] = t % 3; t = (t / 3) | 0; }
  let sum = 0; for (let i = 0; i < 7; i++) sum += c.co[i];
  c.co[7] = (3 - (sum % 3)) % 3;
  return c;
}
function cubeForFlip(f: number): Cubie {
  const c = identity();
  for (let i = 10; i >= 0; i--) { c.eo[i] = f % 2; f = (f / 2) | 0; }
  let sum = 0; for (let i = 0; i < 11; i++) sum += c.eo[i];
  c.eo[11] = sum % 2;
  return c;
}
function cubeForSlice(s: number): Cubie {
  // Choose 4 positions of slice edges for combination rank s (same ranking as sliceCoord).
  const c = identity();
  const pos: number[] = [];
  let rem = s;
  for (let k = 4; k >= 1; k--) {
    let p = k - 1;
    while (binom(p + 1, k) <= rem) p++;
    pos.push(p); rem -= binom(p, k);
  }
  pos.reverse();
  const inSlice = new Array<boolean>(12).fill(false);
  for (const p of pos) inSlice[p] = true;
  let si = 8, ni = 0;
  for (let p = 0; p < 12; p++) c.ep[p] = inSlice[p] ? si++ : ni++;
  return c;
}
function cubeForCornerPerm(r: number): Cubie { const c = identity(); c.cp = permUnrank(r, 8); return c; }
function cubeForEdgePerm(r: number): Cubie { const c = identity(); const p = permUnrank(r, 8); for (let i = 0; i < 8; i++) c.ep[i] = p[i]; return c; }
function cubeForSlicePerm(r: number): Cubie {
  const c = identity();
  const p = permUnrank(r, 4);
  let k = 0;
  for (let pos = 0; pos < 12; pos++) if (pos >= 8) c.ep[pos] = 8 + p[k++];
  return c;
}

// ---------------------------------------------------------------------------
// Move tables and pruning tables, generated once at startup.
// ---------------------------------------------------------------------------

const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495, N_CORN = 40320, N_EDGE = 40320, N_SPERM = 24;
const PHASE2_MOVES = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16]; // U U2 U' D D2 D' R2 F2 L2 B2

let twistMove: Uint16Array, flipMove: Uint16Array, sliceMove: Uint16Array;
let cornMove: Uint16Array, edgeMove: Uint16Array, spermMove: Uint16Array;
let sliceTwistPrune: Int8Array, sliceFlipPrune: Int8Array, sliceCornPrune: Int8Array, sliceEdgePrune: Int8Array;
let twistFlipPrune: Int8Array;
let cornDist: Int8Array;
let pdbU: { move: Uint32Array; dist: Int8Array }, pdbD: { move: Uint32Array; dist: Int8Array };
let pdbS: { move: Uint32Array; dist: Int8Array };
let pdbCU: { move: Uint32Array; dist: Int8Array }, pdbCD: { move: Uint32Array; dist: Int8Array };

function buildCoordMoveTable(n: number, rep: (r: number) => Cubie, coord: (c: Cubie) => number): Uint16Array {
  const tab = new Uint16Array(n * 18);
  for (let r = 0; r < n; r++) {
    const c = rep(r);
    for (let m = 0; m < 18; m++) tab[r * 18 + m] = coord(mul(c, MOVES[m]));
  }
  return tab;
}

/** BFS distances for a pair coordinate (a in [0,na), b in [0,nb)) under the given moves.
 *  BFS starts at the solved pair (startA, startB); distances are to the solved state. */
function buildPairPrune(na: number, nb: number, tabA: Uint16Array, tabB: Uint16Array, moves: number[], startA: number, startB: number): Int8Array {
  const size = na * nb;
  const dist = new Int8Array(size).fill(-1);
  const start = startA * nb + startB;
  dist[start] = 0;
  const queue = new Int32Array(size);
  let qh = 0, qt = 0;
  queue[qt++] = start;
  let seen = 1;
  while (qh < qt && seen < size) {
    const st = queue[qh++];
    const depth = dist[st] + 1;
    const a = (st / nb) | 0, b = st % nb;
    const aRow = a * 18, bRow = b * 18;
    for (const m of moves) {
      const ns = tabA[aRow + m] * nb + tabB[bRow + m];
      if (dist[ns] < 0) { dist[ns] = depth; queue[qt++] = ns; seen++; }
    }
  }
  // Any pair unreachable under these moves (cannot occur for a real cube in the
  // relevant subgroup) gets a large distance so it never under-estimates.
  for (let i = 0; i < size; i++) if (dist[i] < 0) dist[i] = 30;
  return dist;
}


/** BFS distances over a single closed coordinate. */
function bfsDist(n: number, tab: Uint16Array, moves: number[], start: number): Int8Array {
  const dist = new Int8Array(n).fill(-1);
  dist[start] = 0;
  let frontier: number[] = [start];
  let depth = 0;
  while (frontier.length > 0) {
    depth++;
    const next: number[] = [];
    for (const st of frontier) {
      const row = st * 18;
      for (const m of moves) {
        const ns = tab[row + m];
        if (dist[ns] < 0) { dist[ns] = depth; next.push(ns); }
      }
    }
    frontier = next;
  }
  for (let i = 0; i < n; i++) if (dist[i] < 0) dist[i] = 30;
  return dist;
}

const PDB_N = 190080; // P(12,4) placements * 16 flip combos
function pdbRank(pos: number[], flips: number): number {
  const used = new Array<boolean>(12).fill(false);
  let r = 0;
  for (let i = 0; i < 4; i++) {
    let cnt = 0;
    for (let q = 0; q < pos[i]; q++) if (!used[q]) cnt++;
    r = r * (12 - i) + cnt;
    used[pos[i]] = true;
  }
  return r * 16 + flips;
}
function pdbUnrank(state: number): { pos: number[]; flips: number } {
  const flips = state % 16;
  let rank = (state / 16) | 0;
  const pos = new Array<number>(4);
  const used = new Array<boolean>(12).fill(false);
  const divisors = [990, 90, 9, 1];
  for (let i = 0; i < 4; i++) {
    let idx = (rank / divisors[i]) | 0;
    rank -= idx * divisors[i];
    for (let q = 0; q < 12; q++) {
      if (used[q]) continue;
      if (idx === 0) { pos[i] = q; used[q] = true; break; }
      idx--;
    }
  }
  return { pos, flips };
}

/** Pattern database for 4 tracked edges: their placements and flips.
 *  Closed under all moves: a tracked edge at position p moves to the unique
 *  position p' with MOVE.ep[p'] = p, gaining MOVE.eo[p'] orientation. */
function buildEdgePdb(tracked: number[]): { move: Uint32Array; dist: Int8Array } {
  const move = new Uint32Array(PDB_N * 18);
  // Per move, precompute once: destOf[p] = where the piece at p goes, and the
  // orientation the move adds at each destination.
  const destOf: number[][] = [], flipAt: number[][] = [];
  for (let m = 0; m < 18; m++) {
    const M = MOVES[m];
    const d = new Array<number>(12), f = new Array<number>(12);
    for (let q = 0; q < 12; q++) { d[M.ep[q]] = q; f[q] = M.eo[q]; }
    destOf.push(d); flipAt.push(f);
  }
  for (let s = 0; s < PDB_N; s++) {
    const { pos, flips } = pdbUnrank(s);
    for (let m = 0; m < 18; m++) {
      const d = destOf[m], fa = flipAt[m];
      const np = new Array<number>(4);
      let nf = 0;
      for (let i = 0; i < 4; i++) {
        const dest = d[pos[i]];
        np[i] = dest;
        if (((flips >> i) & 1) ^ fa[dest]) nf |= 1 << i;
      }
      move[s * 18 + m] = pdbRank(np, nf);
    }
  }
  const start = pdbRank(tracked.slice(), 0);
  const dist = new Int8Array(PDB_N).fill(-1);
  dist[start] = 0;
  let frontier: number[] = [start];
  let depth = 0;
  while (frontier.length > 0) {
    depth++;
    const next: number[] = [];
    for (const st of frontier) {
      const row = st * 18;
      for (let m = 0; m < 18; m++) {
        const ns = move[row + m];
        if (dist[ns] < 0) { dist[ns] = depth; next.push(ns); }
      }
    }
    frontier = next;
  }
  for (let i = 0; i < PDB_N; i++) if (dist[i] < 0) dist[i] = 30;
  return { move, dist };
}


const CPDB_N = 136080; // P(8,4) placements * 3^4 twists
function cpdbRank(pos: number[], twists: number): number {
  const used = new Array<boolean>(8).fill(false);
  let r = 0;
  for (let i = 0; i < 4; i++) {
    let cnt = 0;
    for (let q = 0; q < pos[i]; q++) if (!used[q]) cnt++;
    r = r * (8 - i) + cnt;
    used[pos[i]] = true;
  }
  return r * 81 + twists;
}
function cpdbUnrank(state: number): { pos: number[]; twists: number } {
  const twists = state % 81;
  let rank = (state / 81) | 0;
  const pos = new Array<number>(4);
  const used = new Array<boolean>(8).fill(false);
  const divisors = [210, 30, 5, 1];
  for (let i = 0; i < 4; i++) {
    let idx = (rank / divisors[i]) | 0;
    rank -= idx * divisors[i];
    for (let q = 0; q < 8; q++) {
      if (used[q]) continue;
      if (idx === 0) { pos[i] = q; used[q] = true; break; }
      idx--;
    }
  }
  return { pos, twists };
}

/** Pattern database for 4 tracked corners: placements and twists (base-3). */
function buildCornerPdb(tracked: number[]): { move: Uint32Array; dist: Int8Array } {
  const move = new Uint32Array(CPDB_N * 18);
  const destOf: number[][] = [], twistAt: number[][] = [];
  for (let m = 0; m < 18; m++) {
    const M = MOVES[m];
    const d = new Array<number>(8), t = new Array<number>(8);
    for (let q = 0; q < 8; q++) { d[M.cp[q]] = q; t[q] = M.co[q]; }
    destOf.push(d); twistAt.push(t);
  }
  for (let s = 0; s < CPDB_N; s++) {
    const { pos, twists } = cpdbUnrank(s);
    const tw = [0, 0, 0, 0];
    let t = twists;
    for (let i = 3; i >= 0; i--) { tw[i] = t % 3; t = (t / 3) | 0; }
    for (let m = 0; m < 18; m++) {
      const d = destOf[m], ta = twistAt[m];
      const np = new Array<number>(4);
      let nt = 0;
      for (let i = 0; i < 4; i++) {
        const dest = d[pos[i]];
        np[i] = dest;
        nt = nt * 3 + ((tw[i] + ta[dest]) % 3);
      }
      move[s * 18 + m] = cpdbRank(np, nt);
    }
  }
  const start = cpdbRank(tracked.slice(), 0);
  const dist = new Int8Array(CPDB_N).fill(-1);
  dist[start] = 0;
  let frontier: number[] = [start];
  let depth = 0;
  while (frontier.length > 0) {
    depth++;
    const next: number[] = [];
    for (const st of frontier) {
      const row = st * 18;
      for (let m = 0; m < 18; m++) {
        const ns = move[row + m];
        if (dist[ns] < 0) { dist[ns] = depth; next.push(ns); }
      }
    }
    frontier = next;
  }
  for (let i = 0; i < CPDB_N; i++) if (dist[i] < 0) dist[i] = 30;
  return { move, dist };
}

function cpdbCoordOf(c: Cubie, tracked: number[]): number {
  const pos = new Array<number>(4);
  let twists = 0;
  for (let i = 0; i < 4; i++) {
    const e = tracked[i];
    for (let p = 0; p < 8; p++) if (c.cp[p] === e) { pos[i] = p; twists = twists * 3 + c.co[p]; break; }
  }
  return cpdbRank(pos, twists);
}

function pdbCoordOf(c: Cubie, tracked: number[]): number {
  const pos = new Array<number>(4);
  let flips = 0;
  for (let i = 0; i < 4; i++) {
    const e = tracked[i];
    for (let p = 0; p < 12; p++) if (c.ep[p] === e) { pos[i] = p; if (c.eo[p]) flips |= 1 << i; break; }
  }
  return pdbRank(pos, flips);
}

function initTables(): void {
  twistMove = buildCoordMoveTable(N_TWIST, cubeForTwist, twistCoord);
  flipMove = buildCoordMoveTable(N_FLIP, cubeForFlip, flipCoord);
  sliceMove = buildCoordMoveTable(N_SLICE, cubeForSlice, sliceCoord);
  cornMove = buildCoordMoveTable(N_CORN, cubeForCornerPerm, cornerPermCoord);
  edgeMove = buildCoordMoveTable(N_EDGE, cubeForEdgePerm, edgePermCoord);
  spermMove = buildCoordMoveTable(N_SPERM, cubeForSlicePerm, slicePermCoord);
  const all: number[] = [];
  for (let m = 0; m < 18; m++) all.push(m);
  twistFlipPrune = buildPairPrune(N_TWIST, N_FLIP, twistMove, flipMove, all, 0, 0);
  cornDist = bfsDist(N_CORN, cornMove, PHASE2_MOVES.concat([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17].filter((m) => !PHASE2_MOVES.includes(m))), 0);
  pdbU = buildEdgePdb([0, 1, 2, 3]);
  pdbD = buildEdgePdb([4, 5, 6, 7]);
  pdbS = buildEdgePdb([8, 9, 10, 11]);
  pdbCU = buildCornerPdb([0, 1, 2, 3]);
  pdbCD = buildCornerPdb([4, 5, 6, 7]);
  const sliceSolved = sliceCoord(identity()); // 494 in this ranking: slice edges home
  sliceTwistPrune = buildPairPrune(N_SLICE, N_TWIST, sliceMove, twistMove, all, sliceSolved, 0);
  sliceFlipPrune = buildPairPrune(N_SLICE, N_FLIP, sliceMove, flipMove, all, sliceSolved, 0);
  sliceCornPrune = buildPairPrune(N_SPERM, N_CORN, spermMove, cornMove, PHASE2_MOVES, 0, 0);
  sliceEdgePrune = buildPairPrune(N_SPERM, N_EDGE, spermMove, edgeMove, PHASE2_MOVES, 0, 0);
}

// ---------------------------------------------------------------------------
// Search. A shared node budget object makes every run deterministic: the
// search stops expanding after a fixed number of nodes, never by the clock.
// ---------------------------------------------------------------------------

type Budget = { left: number };

const MAX_DEPTH = 26;
// Coordinate stacks along the phase-1 path (index = depth).
const p1Twist = new Int32Array(MAX_DEPTH + 1);
const p1Flip = new Int32Array(MAX_DEPTH + 1);
const p1Slice = new Int32Array(MAX_DEPTH + 1);
const p1Corn = new Int32Array(MAX_DEPTH + 1);
const p1Edge = new Int32Array(MAX_DEPTH + 1);
const p1Sperm = new Int32Array(MAX_DEPTH + 1);
const p1Move = new Int32Array(MAX_DEPTH + 1);
// Phase-2 stacks.
const p2Corn = new Int32Array(MAX_DEPTH + 1);
const p2Edge = new Int32Array(MAX_DEPTH + 1);
const p2Sperm = new Int32Array(MAX_DEPTH + 1);
const p2Move = new Int32Array(MAX_DEPTH + 1);

let foundMoves: number[] | null = null;

let p2tt = new Map<number, number>();
/** Phase-2 IDA*: solve from a G1 state within `limit` moves. Coordinates of a
 *  node are computed once, on entry, from its parent's coordinates and the move
 *  that led to it (`moveIn`, -1 at the root). Returns true on success. */
function dfs2(depth: number, limit: number, budget: Budget, moveIn: number): boolean {
  if (budget.left <= 0) return false;
  budget.left--;
  if (moveIn >= 0) {
    const pd = depth - 1;
    p2Corn[depth] = cornMove[p2Corn[pd] * 18 + moveIn];
    p2Edge[depth] = edgeMove[p2Edge[pd] * 18 + moveIn];
    p2Sperm[depth] = spermMove[p2Sperm[pd] * 18 + moveIn];
    p2Move[pd] = moveIn;
  }
  const cp = p2Corn[depth], ep = p2Edge[depth], sp = p2Sperm[depth];
  if (cp === 0 && ep === 0 && sp === 0) { foundMoves = Array.from(p2Move.slice(0, depth)); return true; }
  if (depth >= limit) return false;
  const prune = Math.max(sliceCornPrune[sp * N_CORN + cp], sliceEdgePrune[sp * N_EDGE + ep]);
  if (prune > limit - depth) return false;
  const rem = limit - depth;
  const ttKey = (cp * N_EDGE + ep) * N_SPERM + sp;
  const ttFail = p2tt.get(ttKey);
  if (ttFail !== undefined && ttFail >= rem) return false;
  const prevFace = depth === 0 ? -1 : ((p2Move[depth - 1] / 3) | 0);
  for (const m of PHASE2_MOVES) {
    const face = (m / 3) | 0;
    if (face === prevFace) continue;
    if (prevFace >= 0 && face === (prevFace + 3) % 6 && face < prevFace) continue;
    if (dfs2(depth + 1, limit, budget, m)) return true;
    if (budget.left <= 0) return false;
  }
  if (p2tt.size < 4_000_000) p2tt.set(ttKey, Math.max(ttFail ?? -1, rem));
  return false;
}

/** Phase-1 DFS to EXACTLY `target` moves, ending in G1; then phase 2 gets
 *  `totalLimit - target` moves. Coordinates are computed once per node, on
 *  entry, from the parent's coordinates and `moveIn` (-1 at the root). */
function dfs1Exact(depth: number, target: number, totalLimit: number, budget: Budget, moveIn: number): boolean {
  if (budget.left <= 0) return false;
  budget.left--;
  if (moveIn >= 0) {
    const pd = depth - 1;
    p1Twist[depth] = twistMove[p1Twist[pd] * 18 + moveIn];
    p1Flip[depth] = flipMove[p1Flip[pd] * 18 + moveIn];
    p1Slice[depth] = sliceMove[p1Slice[pd] * 18 + moveIn];
    p1Move[pd] = moveIn;
  }
  const tw = p1Twist[depth], fl = p1Flip[depth], sl = p1Slice[depth];
  const prune1 = Math.max(sliceTwistPrune[sl * N_TWIST + tw], sliceFlipPrune[sl * N_FLIP + fl], twistFlipPrune[tw * N_FLIP + fl]);
  if (depth === target) {
    if (prune1 !== 0) return false;
    // Phase-2 coordinates are only closed inside G1, so compute them from the
    // cubie cube this path reaches, not from move tables tracked along the way.
    let cc = seedCubie;
    for (let i = 0; i < depth; i++) cc = mul(cc, MOVES[p1Move[i]]);
    const cp0 = cornerPermCoord(cc), ep0 = edgePermCoord(cc), sp0 = slicePermCoord(cc);
    p2Corn[0] = cp0; p2Edge[0] = ep0; p2Sperm[0] = sp0;
    const rem = totalLimit - depth;
    const prune2 = Math.max(sliceCornPrune[sp0 * N_CORN + cp0], sliceEdgePrune[sp0 * N_EDGE + ep0]);
    if (prune2 > rem) return false;
    if (dfs2(0, rem, budget, -1)) {
      const head = Array.from(p1Move.slice(0, depth));
      foundMoves = head.concat(foundMoves ?? []);
      return true;
    }
    return false;
  }
  if (prune1 > target - depth) return false;
  const prevFace = depth === 0 ? -1 : ((p1Move[depth - 1] / 3) | 0);
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0;
    if (face === prevFace) continue;
    if (prevFace >= 0 && face === (prevFace + 3) % 6 && face < prevFace) continue;
    if (dfs1Exact(depth + 1, target, totalLimit, budget, m)) return true;
    if (budget.left <= 0) return false;
  }
  return false;
}

let seedCubie: Cubie;
function seedCoords(c: Cubie): void {
  seedCubie = c;
  p1Twist[0] = twistCoord(c); p1Flip[0] = flipCoord(c); p1Slice[0] = sliceCoord(c);
}

function phase1LowerBound(c: Cubie): number {
  const tw = twistCoord(c), fl = flipCoord(c), sl = sliceCoord(c);
  return Math.max(
    sliceTwistPrune[sl * N_TWIST + tw],
    sliceFlipPrune[sl * N_FLIP + fl],
    twistFlipPrune[tw * N_FLIP + fl],
  );
}

/** First solution with total length at most `maxTotal`: phase-1 lengths are
 *  tried in increasing order (exact-depth IDA* into G1, phase 2 takes the rest). */
function findFirst(c: Cubie, maxTotal: number, budget: Budget): number[] | null {
  seedCoords(c);
  p2tt = new Map<number, number>();
  foundMoves = null;
  const lb = phase1LowerBound(c);
  for (let d1 = lb; d1 <= maxTotal; d1++) {
    if (dfs1Exact(0, d1, maxTotal, budget, -1)) return foundMoves;
    if (budget.left <= 0) return null;
  }
  return null;
}

/** Improvement search: the same enumeration with a tighter cap. One pass at
 *  total = cap covers every solution of length at most cap, so this finds a
 *  shorter solution whenever the decomposition has one within budget. */
function findOptimal(c: Cubie, cap: number, budget: Budget): number[] | null {
  return findFirst(c, cap, budget);
}

/** Merge adjacent same-face moves and drop cancellations, to a fixed point. */
function simplify(moves: number[]): number[] {
  const out: number[] = [];
  for (const m of moves) {
    const face = (m / 3) | 0, pow = m % 3; // 0=CW, 1=half, 2=CCW
    const turns = pow === 0 ? 1 : pow === 1 ? 2 : 3; // quarter turns CW
    if (out.length > 0) {
      const last = out[out.length - 1];
      if (((last / 3) | 0) === face) {
        const lp = last % 3;
        const lt = lp === 0 ? 1 : lp === 1 ? 2 : 3;
        const sum = (lt + turns) % 4;
        out.pop();
        if (sum === 1) out.push(face * 3 + 0);
        else if (sum === 2) out.push(face * 3 + 1);
        else if (sum === 3) out.push(face * 3 + 2);
        continue;
      }
    }
    out.push(m);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Whole-cube orientations. Facelet positions/normals in 3D (x: R+, y: U+, z: F+),
// generated from the net in the kit checker's header. A rotation of the whole
// cube gives a new facelet string (positions permuted, colour letters relabelled
// by where each centre moved) and a face map for translating moves back.
// ---------------------------------------------------------------------------

type Vec = [number, number, number];
function faceletFrame(idx: number): { pos: Vec; nrm: Vec } {
  const face = (idx / 9) | 0; // string order U,R,F,D,L,B
  const n = idx % 9, r = (n / 3) | 0, c = n % 3;
  switch (face) {
    case 0: return { pos: [c - 1, 1, r - 1], nrm: [0, 1, 0] };        // U: row0 = B side
    case 1: return { pos: [1, 1 - r, 1 - c], nrm: [1, 0, 0] };        // R: col0 = F side
    case 2: return { pos: [c - 1, 1 - r, 1], nrm: [0, 0, 1] };        // F
    case 3: return { pos: [c - 1, -1, 1 - r], nrm: [0, -1, 0] };      // D: row0 = F side
    case 4: return { pos: [-1, 1 - r, c - 1], nrm: [-1, 0, 0] };      // L: col0 = B side
    default: return { pos: [1 - c, 1 - r, -1], nrm: [0, 0, -1] };     // B: col0 = R side
  }
}

const FACE_LETTERS = 'URFDLB';
type Rot = { perm: number[]; faceMap: number[] };

function buildRotation(rot: (v: Vec) => Vec): Rot {
  const landing = new Array<number>(54);
  const key = (p: Vec, n: Vec) => `${p[0]},${p[1]},${p[2]}|${n[0]},${n[1]},${n[2]}`;
  const targetIndex = new Map<string, number>();
  for (let t = 0; t < 54; t++) { const f = faceletFrame(t); targetIndex.set(key(f.pos, f.nrm), t); }
  for (let s = 0; s < 54; s++) {
    const f = faceletFrame(s);
    const t = targetIndex.get(key(rot(f.pos), rot(f.nrm)));
    if (t === undefined) throw new Error('rotation frame mismatch');
    landing[t] = s;
  }
  const faceOf = (idx: number) => (idx / 9) | 0;
  const faceMap = new Array<number>(6);
  for (let f = 0; f < 6; f++) {
    for (let t = 0; t < 54; t++) if (landing[t] === 9 * f + 4) { faceMap[f] = faceOf(t); break; }
  }
  return { perm: landing, faceMap };
}

function rotateFacelets(s: string, rot: Rot): string {
  const out = new Array<string>(54);
  for (let t = 0; t < 54; t++) {
    const ch = s[rot.perm[t]];
    const oldFace = FACE_LETTERS.indexOf(ch);
    out[t] = FACE_LETTERS[rot.faceMap[oldFace]];
  }
  return out.join('');
}

const ROTATIONS: Rot[] = [
  buildRotation((v) => v),                                            // identity
  buildRotation(([x, y, z]) => [x, -z, y]),                           // about R axis: F/B become U/D axis
  buildRotation(([x, y, z]) => [-y, x, z]),                           // about F axis: L/R become U/D axis
];

/** Translate a solution found in a rotated frame back to the original frame. */
function unrotateMoves(moves: number[], rot: Rot): number[] {
  const inv = new Array<number>(6);
  for (let f = 0; f < 6; f++) inv[rot.faceMap[f]] = f;
  return moves.map((m) => inv[(m / 3) | 0] * 3 + (m % 3));
}

function invertSolution(moves: number[]): number[] {
  const out: number[] = [];
  for (let i = moves.length - 1; i >= 0; i--) {
    const m = moves[i], p = m % 3;
    out.push(((m / 3) | 0) * 3 + (p === 0 ? 2 : p === 2 ? 0 : 1));
  }
  return out;
}


// ---------------------------------------------------------------------------
// Full-cube IDA* with an admissible heuristic: the max of the phase-1 bound,
// the corner-permutation distance and the two 4-edge pattern databases.
// Used to shorten solutions past the two-phase optimum on stubborn cubes.
// ---------------------------------------------------------------------------

const idaCp: Int8Array[] = [];
const idaEp: Int8Array[] = [];
const idaTw = new Int32Array(MAX_DEPTH + 1);
const idaFl = new Int32Array(MAX_DEPTH + 1);
const idaSl = new Int32Array(MAX_DEPTH + 1);
const idaCorn = new Int32Array(MAX_DEPTH + 1);
const idaPdbU = new Int32Array(MAX_DEPTH + 1);
const idaPdbD = new Int32Array(MAX_DEPTH + 1);
const idaPdbS = new Int32Array(MAX_DEPTH + 1);
const idaPdbCU = new Int32Array(MAX_DEPTH + 1);
const idaPdbCD = new Int32Array(MAX_DEPTH + 1);
const idaMove = new Int32Array(MAX_DEPTH + 1);
for (let d = 0; d <= MAX_DEPTH; d++) { idaCp.push(new Int8Array(8)); idaEp.push(new Int8Array(12)); }

function idaHeuristic(depth: number): number {
  const tw = idaTw[depth], fl = idaFl[depth], sl = idaSl[depth];
  let h = sliceTwistPrune[sl * N_TWIST + tw];
  const h2 = sliceFlipPrune[sl * N_FLIP + fl];
  if (h2 > h) h = h2;
  const h3 = twistFlipPrune[tw * N_FLIP + fl];
  if (h3 > h) h = h3;
  const h4 = cornDist[idaCorn[depth]];
  if (h4 > h) h = h4;
  const h5 = pdbU.dist[idaPdbU[depth]];
  if (h5 > h) h = h5;
  const h6 = pdbD.dist[idaPdbD[depth]];
  if (h6 > h) h = h6;
  const h7 = pdbS.dist[idaPdbS[depth]];
  if (h7 > h) h = h7;
  const h8 = pdbCU.dist[idaPdbCU[depth]];
  if (h8 > h) h = h8;
  const h9 = pdbCD.dist[idaPdbCD[depth]];
  if (h9 > h) h = h9;
  return h;
}

function idaSolved(depth: number): boolean {
  if (idaTw[depth] !== 0 || idaFl[depth] !== 0 || idaCorn[depth] !== 0) return false;
  const cp = idaCp[depth], ep = idaEp[depth];
  for (let i = 0; i < 8; i++) if (cp[i] !== i) return false;
  for (let i = 0; i < 12; i++) if (ep[i] !== i) return false;
  return true;
}

let idaFound: number[] | null = null;
function idaDfs(depth: number, bound: number, budget: Budget): boolean {
  if (budget.left <= 0) return false;
  budget.left -= 3;
  if (idaSolved(depth)) { idaFound = Array.from(idaMove.slice(0, depth)); return true; }
  if (depth >= bound) return false;
  if (depth + idaHeuristic(depth) > bound) return false;
  const prevFace = depth === 0 ? -1 : ((idaMove[depth - 1] / 3) | 0);
  const cp = idaCp[depth], ep = idaEp[depth];
  const tw = idaTw[depth], fl = idaFl[depth], sl = idaSl[depth];
  const cn = idaCorn[depth], pu = idaPdbU[depth], pd = idaPdbD[depth];
  const ps = idaPdbS[depth], pcu = idaPdbCU[depth], pcd = idaPdbCD[depth];
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0;
    if (face === prevFace) continue;
    if (prevFace >= 0 && face === (prevFace + 3) % 6 && face < prevFace) continue;
    const M = MOVES[m];
    const ncp = idaCp[depth + 1], nep = idaEp[depth + 1];
    for (let i = 0; i < 8; i++) ncp[i] = cp[M.cp[i]];
    for (let i = 0; i < 12; i++) nep[i] = ep[M.ep[i]];
    idaTw[depth + 1] = twistMove[tw * 18 + m];
    idaFl[depth + 1] = flipMove[fl * 18 + m];
    idaSl[depth + 1] = sliceMove[sl * 18 + m];
    idaCorn[depth + 1] = cornMove[cn * 18 + m];
    idaPdbU[depth + 1] = pdbU.move[pu * 18 + m];
    idaPdbD[depth + 1] = pdbD.move[pd * 18 + m];
    idaPdbS[depth + 1] = pdbS.move[ps * 18 + m];
    idaPdbCU[depth + 1] = pdbCU.move[pcu * 18 + m];
    idaPdbCD[depth + 1] = pdbCD.move[pcd * 18 + m];
    idaMove[depth] = m;
    if (idaDfs(depth + 1, bound, budget)) return true;
    if (budget.left <= 0) return false;
  }
  return false;
}

/** Shortest solution of length at most `cap`, or null (also null when the
 *  budget runs out mid-proof: inconclusive, never a wrong answer). */
function idaSolve(c: Cubie, cap: number, budget: Budget): number[] | null {
  idaCp[0].set(c.cp); idaEp[0].set(c.ep);
  idaTw[0] = twistCoord(c); idaFl[0] = flipCoord(c); idaSl[0] = sliceCoord(c);
  idaCorn[0] = cornerPermCoord(c);
  idaPdbU[0] = pdbCoordOf(c, [0, 1, 2, 3]);
  idaPdbD[0] = pdbCoordOf(c, [4, 5, 6, 7]);
  idaPdbS[0] = pdbCoordOf(c, [8, 9, 10, 11]);
  idaPdbCU[0] = cpdbCoordOf(c, [0, 1, 2, 3]);
  idaPdbCD[0] = cpdbCoordOf(c, [4, 5, 6, 7]);
  idaFound = null;
  let bound = idaHeuristic(0);
  while (bound <= cap) {
    if (idaDfs(0, bound, budget)) return idaFound;
    if (budget.left <= 0) return null;
    bound++;
  }
  return null;
}


/** Apply a move list to a cubie cube. */
function applyMoves(c: Cubie, moves: number[]): Cubie {
  let out = c;
  for (const m of moves) out = mul(out, MOVES[m]);
  return out;
}

/** Large-neighbourhood polish: cut a window out of the incumbent solution and
 *  re-solve just that segment with IDA*. The segment from state X (after the
 *  prefix) to state Y (after the window) is replaced by solving the cube
 *  Z = Y^-1 * X with a cap one move under the window's length. Small caps keep
 *  each re-solve cheap; any success shortens the whole solution. */
function polish(best: number[], base: Cubie, budget: Budget): number[] {
  let cur = best;
  const windowSizes = [10, 12, 8, 11, 9, 13];
  for (let pass = 0; pass < 2; pass++) {
    const passStart = cur.length;
    for (const k of windowSizes) {
    if (budget.left <= 0) break;
    let i = 0;
    while (i + k <= cur.length && budget.left > 0) {
      const prefix = cur.slice(0, i);
      const window = cur.slice(i, i + k);
      const suffix = cur.slice(i + k);
      const x = applyMoves(base, prefix);
      const y = applyMoves(x, window);
      const z = mul(inverseCube(y), x);
      const sub: Budget = { left: Math.min(budget.left, 2_500_000) };
      const w = idaSolve(z, k - 1, sub);
      budget.left -= Math.min(budget.left, 2_500_000) - sub.left;
      if (w !== null) {
        const cand = simplify([...prefix, ...w, ...suffix]);
        if (cand.length < cur.length) { cur = cand; continue; } // retry same offset on the shorter solution
      }
      i++;
    }
    }
    if (cur.length === passStart) break;
  }
  return cur;
}

// ---------------------------------------------------------------------------
// Per-cube solving: variants + improvement passes under one node budget.
// ---------------------------------------------------------------------------

function solveCube(facelets: string, totalBudget: number): number[] {
  const base = fromFacelets(facelets);
  if (base === null) return [];
  if (toFacelets(base) === 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB') return [];
  const budget: Budget = { left: totalBudget };

  const variants: { cube: Cubie; mapBack: (m: number[]) => number[] }[] = [];
  for (const rot of ROTATIONS) {
    const s = rot === ROTATIONS[0] ? facelets : rotateFacelets(facelets, rot);
    const c = fromFacelets(s);
    if (c === null) continue;
    variants.push({ cube: c, mapBack: (m) => unrotateMoves(m, rot) });
    const inv = inverseCube(c);
    variants.push({ cube: inv, mapBack: (m) => unrotateMoves(invertSolution(m), rot) });
  }

  const spend = (fn: (b: Budget) => number[] | null, cap: number): number[] | null => {
    const sub: Budget = { left: Math.min(cap, budget.left) };
    const out = fn(sub);
    budget.left -= Math.min(cap, budget.left) - sub.left;
    return out;
  };

  // Step 1: a guaranteed first solution from the plain orientation.
  let best: number[] | null = null;
  const first = spend((b) => findFirst(variants[0].cube, 22, b), 3_000_000);
  if (first !== null) best = simplify(variants[0].mapBack(first));
  if (best === null) {
    const retry = spend((b) => findFirst(variants[0].cube, 24, b), 30_000_000);
    if (retry !== null) best = simplify(variants[0].mapBack(retry));
  }
  if (best === null) return [];

  // Step 2: shorten. Each variant, in turn, tries to prove out a solution of
  // length at most (incumbent - 1); the shared budget is split evenly among the
  // variants that remain, recomputed each round. Deterministic throughout.
  let failRounds = 0;
  const step2Floor = (totalBudget * 0.6) | 0;
  while (budget.left > step2Floor && best.length > 10 && failRounds < 2) {
    let improved = false;
    for (let vi = 0; vi < variants.length && budget.left > 0; vi++) {
      const share = Math.max(1, ((budget.left - step2Floor) / (variants.length - vi)) | 0);
      const cap = best.length - 1;
      const sol = spend((b) => findOptimal(variants[vi].cube, cap, b), share);
      if (sol !== null) {
        const mapped = simplify(variants[vi].mapBack(sol));
        if (mapped.length < best.length) { best = mapped; improved = true; }
      }
    }
    failRounds = improved ? 0 : failRounds + 1;
  }

  // Step 2.5: full-cube IDA* on the plain orientation and its inverse, aiming
  // one move under the incumbent. This is the expensive, high-value pass.
  // Polish pass: window re-solves draw on the shared budget.
  best = polish(best, base, budget);

  const idaBudget: Budget = { left: 0 };
  while (budget.left > 0 && best.length >= 19) {
    let improved = false;
    const targets: { cube: Cubie; back: (m: number[]) => number[] }[] = [
      { cube: base, back: (m) => m },
      { cube: inverseCube(base), back: (m) => invertSolution(m) },
    ];
    for (let ti = 0; ti < targets.length; ti++) {
      if (budget.left <= 0) break;
      const t = targets[ti];
      const share = ti === 0 ? Math.max(1, ((budget.left * 2) / 3) | 0) : budget.left;
      const sol = spend((b) => idaSolve(t.cube, best!.length - 1, b), share);
      if (sol !== null) {
        const cand = simplify(t.back(sol));
        if (cand.length < best!.length) { best = cand; improved = true; }
      }
    }
    if (!improved) break;
  }

  // Step 3: one-move prefixes. Solving (prefix + cube) with two-phase and
  // prepending the prefix shifts the phase boundary; a shorter total can hide
  // there. Both the prefixed cube and its inverse are tried.
  while (budget.left > 0 && best.length > 11) {
    let improved = false;
    for (let p = 0; p < 18 && budget.left > 0; p++) {
      const pre = mul(base, MOVES[p]);
      const tries: { cube: Cubie; back: (m: number[]) => number[] }[] = [
        { cube: pre, back: (m) => [p, ...m] },
        { cube: inverseCube(pre), back: (m) => [p, ...invertSolution(m)] },
      ];
      for (const t of tries) {
        if (budget.left <= 0) break;
        const share = Math.max(1, (budget.left / 36) | 0);
        const sol = spend((b) => findFirst(t.cube, best!.length - 2, b), share);
        if (sol !== null) {
          const cand = simplify(t.back(sol));
          if (cand.length < best!.length) { best = cand; improved = true; }
        }
      }
    }
    if (!improved) break;
  }
  return best;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const MOVE_NAME = (m: number): string => {
  const f = FACE_LETTERS[(m / 3) | 0], p = m % 3;
  return p === 0 ? f : p === 1 ? f + '2' : f + "'";
};

function main(): void {
  initTables();
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const PER_CUBE_BUDGET = 46_000_000;
  for (const id of readdirSync(I).sort()) {
    const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
    const sol = solveCube(facelets, PER_CUBE_BUDGET);
    mkdirSync(join(O, id), { recursive: true });
    writeFileSync(join(O, id, 'solution.txt'), sol.map(MOVE_NAME).join(' ') + '\n');
  }
}

main();

