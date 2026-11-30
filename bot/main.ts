/* Cubie model and coordinate helpers adapted from the supplied entry.

Copyright (c) 2013-2017 Petri Lehtinen <petri@digip.org>
Copyright (c) 2018 Ludovic Fernandez

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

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
  {
    cp: [3, 0, 1, 2, 4, 5, 6, 7],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  }, // U
  {
    cp: [4, 1, 2, 0, 7, 5, 6, 3],
    co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  }, // R
  {
    cp: [1, 5, 2, 3, 0, 4, 6, 7],
    co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11],
    eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  }, // F
  {
    cp: [0, 1, 2, 3, 5, 6, 7, 4],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  }, // D
  {
    cp: [0, 2, 6, 3, 4, 1, 5, 7],
    co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  }, // L
  {
    cp: [0, 1, 3, 7, 4, 5, 2, 6],
    co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7],
    eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
  }, // B
];

function mul(a: Cubie, b: Cubie): Cubie {
  const cp = new Array<number>(8),
    co = new Array<number>(8);
  const ep = new Array<number>(12),
    eo = new Array<number>(12);
  for (let i = 0; i < 8; i++) {
    const f = b.cp[i];
    cp[i] = a.cp[f];
    co[i] = (a.co[f] + b.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    const f = b.ep[i];
    ep[i] = a.ep[f];
    eo[i] = (a.eo[f] + b.eo[i]) % 2;
  }
  return { cp, co, ep, eo };
}

function identity(): Cubie {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

/** The 18 moves as cubie cubes: MOVES[face * 3 + power]. */
const MOVES: Cubie[] = (() => {
  const out: Cubie[] = [];
  for (let f = 0; f < 6; f++) {
    let cur = identity();
    for (let p = 0; p < 3; p++) {
      cur = mul(cur, BASIC[f]);
      out.push(cur);
    }
  }
  return out;
})();

function inverseCube(c: Cubie): Cubie {
  const cp = new Array<number>(8),
    co = new Array<number>(8);
  const ep = new Array<number>(12),
    eo = new Array<number>(12);
  for (let i = 0; i < 8; i++) {
    cp[c.cp[i]] = i;
    co[c.cp[i]] = (3 - c.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    ep[c.ep[i]] = i;
    eo[c.ep[i]] = c.eo[i];
  }
  return { cp, co, ep, eo };
}

// Facelet parsing (Kociemba order U, R, F, D, L, B; the kit checker's tables).
const CORNER_FACELET = [
  [8, 9, 20],
  [6, 18, 38],
  [0, 36, 47],
  [2, 45, 11],
  [29, 26, 15],
  [27, 44, 24],
  [33, 53, 42],
  [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10],
  [7, 19],
  [3, 37],
  [1, 46],
  [32, 16],
  [28, 25],
  [30, 43],
  [34, 52],
  [23, 12],
  [21, 41],
  [50, 39],
  [48, 14],
];
const CORNER_COLOR = ["URF", "UFL", "ULB", "UBR", "DFR", "DLF", "DBL", "DRB"];
const EDGE_COLOR = ["UR", "UF", "UL", "UB", "DR", "DF", "DL", "DB", "FR", "FL", "BL", "BR"];

function fromFacelets(s: string): Cubie | null {
  if (s.length !== 54) return null;
  const cp = new Array<number>(8),
    co = new Array<number>(8);
  const ep = new Array<number>(12),
    eo = new Array<number>(12);
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    for (; ori < 3; ori++) {
      const ch = s[CORNER_FACELET[i][ori]];
      if (ch === "U" || ch === "D") break;
    }
    if (ori === 3) return null;
    const c1 = s[CORNER_FACELET[i][ori]];
    const c2 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const c3 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const want = c1 + c2 + c3;
    const idx = CORNER_COLOR.indexOf(want);
    if (idx < 0) return null;
    cp[i] = idx;
    co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const c1 = s[EDGE_FACELET[i][0]],
      c2 = s[EDGE_FACELET[i][1]];
    let idx = EDGE_COLOR.indexOf(c1 + c2);
    if (idx >= 0) {
      ep[i] = idx;
      eo[i] = 0;
      continue;
    }
    idx = EDGE_COLOR.indexOf(c2 + c1);
    if (idx < 0) return null;
    ep[i] = idx;
    eo[i] = 1;
  }
  return { cp, co, ep, eo };
}

function toFacelets(c: Cubie): string {
  const out = new Array<string>(54);
  const FACES = "URFDLB";
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++)
    for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  for (let i = 0; i < 12; i++)
    for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  return out.join("");
}

// ---------------------------------------------------------------------------
// Coordinates
// ---------------------------------------------------------------------------

function twistCoord(c: Cubie): number {
  let r = 0;
  for (let i = 0; i < 7; i++) r = r * 3 + c.co[i];
  return r;
}
function flipCoord(c: Cubie): number {
  let r = 0;
  for (let i = 0; i < 11; i++) r = r * 2 + c.eo[i];
  return r;
}

const BINOM: number[][] = (() => {
  const b: number[][] = [];
  for (let n = 0; n <= 12; n++) {
    b.push(new Array<number>(13).fill(0));
    b[n][0] = 1;
    b[n][n] = 1;
    for (let k = 1; k < n; k++) b[n][k] = b[n - 1][k - 1] + b[n - 1][k];
  }
  return b;
})();
function binom(n: number, k: number): number {
  return k < 0 || k > n || n < 0 ? 0 : BINOM[n][k];
}

/** Combination coordinate (0..494) of the positions of the 4 slice edges (FR FL BL BR = 8..11). */
function sliceCoord(c: Cubie): number {
  let r = 0,
    k = 0;
  for (let p = 0; p < 12; p++)
    if (c.ep[p] >= 8) {
      k++;
      r += binom(p, k);
    }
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
function cornerPermCoord(c: Cubie): number {
  return permRank(c.cp);
}
function edgePermCoord(c: Cubie): number {
  return permRank(c.ep.slice(0, 8));
}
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
function fact(n: number): number {
  return FACT[n];
}

/** A representative cubie cube for each coordinate value, used to build move tables. */
function cubeForTwist(t: number): Cubie {
  const c = identity();
  for (let i = 6; i >= 0; i--) {
    c.co[i] = t % 3;
    t = (t / 3) | 0;
  }
  let sum = 0;
  for (let i = 0; i < 7; i++) sum += c.co[i];
  c.co[7] = (3 - (sum % 3)) % 3;
  return c;
}
function cubeForFlip(f: number): Cubie {
  const c = identity();
  for (let i = 10; i >= 0; i--) {
    c.eo[i] = f % 2;
    f = (f / 2) | 0;
  }
  let sum = 0;
  for (let i = 0; i < 11; i++) sum += c.eo[i];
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
    pos.push(p);
    rem -= binom(p, k);
  }
  pos.reverse();
  const inSlice = new Array<boolean>(12).fill(false);
  for (const p of pos) inSlice[p] = true;
  let si = 8,
    ni = 0;
  for (let p = 0; p < 12; p++) c.ep[p] = inSlice[p] ? si++ : ni++;
  return c;
}
function cubeForCornerPerm(r: number): Cubie {
  const c = identity();
  c.cp = permUnrank(r, 8);
  return c;
}
function cubeForEdgePerm(r: number): Cubie {
  const c = identity();
  const p = permUnrank(r, 8);
  for (let i = 0; i < 8; i++) c.ep[i] = p[i];
  return c;
}
function cubeForSlicePerm(r: number): Cubie {
  const c = identity();
  const p = permUnrank(r, 4);
  let k = 0;
  for (let pos = 0; pos < 12; pos++) if (pos >= 8) c.ep[pos] = 8 + p[k++];
  return c;
}

type Vec = [number, number, number];
function faceletFrame(idx: number): { pos: Vec; nrm: Vec } {
  const face = (idx / 9) | 0; // string order U,R,F,D,L,B
  const n = idx % 9,
    r = (n / 3) | 0,
    c = n % 3;
  switch (face) {
    case 0:
      return { pos: [c - 1, 1, r - 1], nrm: [0, 1, 0] }; // U: row0 = B side
    case 1:
      return { pos: [1, 1 - r, 1 - c], nrm: [1, 0, 0] }; // R: col0 = F side
    case 2:
      return { pos: [c - 1, 1 - r, 1], nrm: [0, 0, 1] }; // F
    case 3:
      return { pos: [c - 1, -1, 1 - r], nrm: [0, -1, 0] }; // D: row0 = F side
    case 4:
      return { pos: [-1, 1 - r, c - 1], nrm: [-1, 0, 0] }; // L: col0 = B side
    default:
      return { pos: [1 - c, 1 - r, -1], nrm: [0, 0, -1] }; // B: col0 = R side
  }
}

const FACE_LETTERS = "URFDLB";
type Rot = { perm: number[]; faceMap: number[] };

function buildRotation(rot: (v: Vec) => Vec): Rot {
  const landing = new Array<number>(54);
  const key = (p: Vec, n: Vec) => `${p[0]},${p[1]},${p[2]}|${n[0]},${n[1]},${n[2]}`;
  const targetIndex = new Map<string, number>();
  for (let t = 0; t < 54; t++) {
    const f = faceletFrame(t);
    targetIndex.set(key(f.pos, f.nrm), t);
  }
  for (let s = 0; s < 54; s++) {
    const f = faceletFrame(s);
    const t = targetIndex.get(key(rot(f.pos), rot(f.nrm)));
    if (t === undefined) throw new Error("rotation frame mismatch");
    landing[t] = s;
  }
  const faceOf = (idx: number) => (idx / 9) | 0;
  const faceMap = new Array<number>(6);
  for (let f = 0; f < 6; f++) {
    for (let t = 0; t < 54; t++)
      if (landing[t] === 9 * f + 4) {
        faceMap[f] = faceOf(t);
        break;
      }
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
  return out.join("");
}

const ROTATIONS: Rot[] = [
  buildRotation((v) => v), // identity
  buildRotation(([x, y, z]) => [x, -z, y]), // about R axis: F/B become U/D axis
  buildRotation(([x, y, z]) => [-y, x, z]), // about F axis: L/R become U/D axis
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
    const m = moves[i],
      p = m % 3;
    out.push(((m / 3) | 0) * 3 + (p === 0 ? 2 : p === 2 ? 0 : 1));
  }

  return out;
}
const all = MOVES.map((_, m) => m);
const halfGroup = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16];
const oriented = all.filter((m) => flipCoord(MOVES[m]) === 0);
function transition(count, representative, rank, moves = all) {
  const table = new Uint16Array(count * 18);
  for (let i = 0; i < count; i++) {
    const cube = representative(i);
    for (const m of moves) table[i * 18 + m] = rank(mul(cube, MOVES[m]));
  }
  return table;
}
const twist = transition(2187, cubeForTwist, twistCoord);
const flip = transition(2048, cubeForFlip, flipCoord);
const slice = transition(495, cubeForSlice, sliceCoord);
const corners = transition(40320, cubeForCornerPerm, cornerPermCoord, halfGroup);
const edges = transition(40320, cubeForEdgePerm, edgePermCoord, halfGroup);
const middle = transition(24, cubeForSlicePerm, slicePermCoord, halfGroup);

function pairDistances(a, b, goal, moves) {
  const width = b.length / 18,
    size = (a.length / 18) * width;
  const dist = new Uint8Array(size).fill(255),
    queue = new Uint32Array(size);
  let end = 1;
  queue[0] = goal;
  dist[goal] = 0;
  for (let i = 0; i < end; i++) {
    const key = queue[i],
      x = Math.floor(key / width) * 18,
      y = (key % width) * 18;
    for (const m of moves) {
      const next = a[x + m] * width + b[y + m];
      if (dist[next] === 255) {
        dist[next] = dist[key] + 1;
        queue[end++] = next;
      }
    }
  }
  return dist;
}
const cornerMiddle = pairDistances(corners, middle, 0, halfGroup);
const edgeMiddle = pairDistances(edges, middle, 0, halfGroup);
const solvedSlice = sliceCoord(identity());
const orientDist = pairDistances(flip, new Uint16Array(18), 0, all);
const restricted = pairDistances(slice, twist, solvedSlice * 2187, oriented);

// The face-layer cycles plus their R2 bridge span A8. Complete
// the remaining corner permutation after the three earlier table descents.
const letters = "URFDLB";
function notation(word) {
  return word.split(" ").map((t) => 3 * letters.indexOf(t[0]) + (t[1] === "2" ? 1 : t[1] === "'" ? 2 : 0));
}
const cycle = notation("R' F R' B2 R F' R' B2 R2");
const macros = [];
for (const u of [0, 1, 2, 3, 4, 5])
  for (const r of [0, 1, 2, 3, 4, 5]) {
    if (r % 3 === u % 3) continue;
    const normals = [
      [0, 1, 0],
      [1, 0, 0],
      [0, 0, 1],
      [0, -1, 0],
      [-1, 0, 0],
      [0, 0, -1],
    ];
    const a = normals[r],
      b = normals[u];
    const cross = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const f = normals.findIndex((n) => n.every((v, i) => v === cross[i]));
    const faces = [u, r, f, (u + 3) % 6, (r + 3) % 6, (f + 3) % 6];
    for (const seq of [cycle, invertSolution(cycle)]) {
      const path = seq.map((m) => 3 * faces[Math.floor(m / 3)] + (m % 3));
      const move = path.reduce((c, m) => mul(c, MOVES[m]), identity());
      // Only orientation-preserving cycles are suitable for this frame.
      if (!move.co.some(Boolean) && !move.eo.some(Boolean) && move.ep.every((p, i) => p === i))
        macros.push({ path, move });
    }
  }
for (const { path } of macros.slice(0, 2)) {
  const bridge = [4, ...path, 4];
  macros.push({ path: bridge, move: bridge.reduce((c, m) => mul(c, MOVES[m]), identity()) });
}
const cornerFix = new Int8Array(40320).fill(-1);
{
  const queue = [0];
  cornerFix[0] = -2;
  for (let i = 0; i < queue.length; i++) {
    const c = cubeForCornerPerm(queue[i]);
    for (let j = 0; j < macros.length; j++) {
      const k = cornerPermCoord(mul(c, macros[j].move));
      if (cornerFix[k] === -1) {
        cornerFix[k] = j;
        queue.push(k);
      }
    }
  }
  if (queue.length !== 20160) throw Error("Incomplete corner subgroup");
}
function fallback(start) {
  let c = start;
  const path = [];
  function descend(dist, rank, moves) {
    let k = rank(c);
    while (dist[k] > 0) {
      const m = moves.find((m) => dist[rank(mul(c, MOVES[m]))] + 1 === dist[k]);
      c = mul(c, MOVES[m]);
      path.push(m);
      k = rank(c);
    }
  }
  descend(orientDist, flipCoord, all);
  descend(restricted, (c) => sliceCoord(c) * 2187 + twistCoord(c), oriented);
  descend(edgeMiddle, (c) => edgePermCoord(c) * 24 + slicePermCoord(c), halfGroup);
  while (cornerPermCoord(c) !== 0) {
    for (const m of invertSolution(macros[cornerFix[cornerPermCoord(c)]].path)) {
      path.push(m);
      c = mul(c, MOVES[m]);
    }
  }
  return path;
}

const sym = [];
for (const swap of [false, true])
  for (const sx of [1, -1])
    for (const sy of [1, -1])
      for (const sz of [1, -1])
        sym.push(buildRotation(([x, y, z]) => [sx * (swap ? z : x), sy * y, sz * (swap ? x : z)]));
const inverseSym = sym.map((g) => sym.findIndex((h) => g.faceMap.every((f, i) => h.faceMap[f] === i)));
function transformed(c, g) {
  return fromFacelets(rotateFacelets(toFacelets(c), g));
}
const twistSym = new Uint16Array(2187 * 16);
const flipSym = new Uint16Array(2048 * 16);
const sliceSym = new Uint32Array(495 * 16);
for (let s = 0; s < 16; s++) {
  for (let i = 0; i < 2187; i++) twistSym[i * 16 + s] = twistCoord(transformed(cubeForTwist(i), sym[s]));
  for (let i = 0; i < 2048; i++) flipSym[i * 16 + s] = flipCoord(transformed(cubeForFlip(i), sym[s]));
  for (let i = 0; i < 495; i++) {
    const c = transformed(cubeForSlice(i), sym[s]);
    sliceSym[i * 16 + s] = sliceCoord(c) * 2048 + flipCoord(c);
  }
}
const orbit = new Uint32Array(495 * 2048).fill(0xffffffff);
const reps = [],
  stabilizers = [];
for (let k = 0; k < orbit.length; k++) {
  if (orbit[k] !== 0xffffffff) continue;
  const orbitId = reps.length;
  reps.push(k);
  const same = [];
  for (let s = 15; s >= 0; s--) {
    const key = sliceSym[(k >>> 11) * 16 + s] ^ flipSym[(k & 2047) * 16 + s];
    orbit[key] = orbitId * 16 + inverseSym[s];
    if (key === k && s !== 0) same.push(s);
  }
  stabilizers.push(same);
}
const symStep = new Uint32Array(reps.length * 18);
for (let i = 0; i < reps.length; i++) {
  const a = (reps[i] >>> 11) * 18,
    b = (reps[i] & 2047) * 18;
  for (const m of all) symStep[18 * i + m] = orbit[slice[a + m] * 2048 + flip[b + m]];
}
// Store distance + 1. Zero denotes an unseen state beyond the BFS radius.
const radius = 9,
  pdb = new Uint8Array(reps.length * 2187);
function distanceIndex(t, f, l) {
  const v = orbit[l * 2048 + f];
  return (v >>> 4) * 2187 + twistSym[t * 16 + (v & 15)];
}
function buildPruning() {
  const goal = distanceIndex(0, 0, solvedSlice);
  pdb[goal] = 1;
  for (let level = 1; level <= radius; level++) {
    for (let key = 0; key < pdb.length; key++) {
      if (pdb[key] !== level) continue;
      const cls = Math.floor(key / 2187),
        row = cls * 18,
        t = (key - cls * 2187) * 18;
      for (let m = 0; m < 18; m++) {
        const v = symStep[row + m],
          a = v >>> 4,
          b = twistSym[twist[t + m] * 16 + (v & 15)];
        const base = a * 2187;
        if (pdb[base + b]) continue;
        pdb[base + b] = level + 1;
        for (const s of stabilizers[a]) pdb[base + twistSym[b * 16 + s]] = level + 1;
      }
    }
  }
}
buildPruning();
const blocks = Math.ceil(pdb.length / 32);
const occupied = new Uint32Array(blocks),
  offsets = new Uint32Array(blocks);
function bitCount(x) {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}
let numMasks = 0;
for (let block = 0; block < blocks; block++) {
  let bits = 0;
  for (let b = 0; b < 32; b++) {
    const n = pdb[block * 32 + b];
    if (n && n <= 8) bits |= 1 << b;
  }
  occupied[block] = bits;
  offsets[block] = numMasks;
  numMasks += bitCount(bits);
}
const down = new Uint32Array(numMasks),
  flat = new Uint32Array(numMasks);
for (let block = 0; block < blocks; block++) {
  let bits = occupied[block],
    id = offsets[block];
  while (bits) {
    const bit = bits & -bits,
      k = block * 32 + 31 - Math.clz32(bit);
    bits ^= bit;
    const a = Math.floor(k / 2187),
      t = (k - a * 2187) * 18,
      r = a * 18,
      level = pdb[k];
    let shorter = 0,
      equal = 0;
    for (let m = 0; m < 18; m++) {
      const v = symStep[r + m],
        tw = twistSym[twist[t + m] * 16 + (v & 15)];
      const d = pdb[(v >>> 4) * 2187 + tw];
      if (d < level && d) shorter |= 1 << m;
      if (d === level) equal |= 1 << m;
    }
    down[id] = shorter;
    flat[id++] = equal;
  }
}
// Each table translates an 18-bit mask out of a symmetry and an axis frame.
const lut = new Uint32Array(3 * 16 * 192);
for (let axis = 0; axis < 3; axis++)
  for (let s = 0; s < 16; s++) {
    const g = sym[s],
      twistSign = (s.toString(2).split("1").length - 1) % 2; // swap and each negative axis reflect
    const slots = all.map((m) => {
      const f = g.faceMap[ROTATIONS[axis].faceMap[Math.floor(m / 3)]];
      return 3 * f + (twistSign ? 2 - (m % 3) : m % 3);
    });
    for (let c = 0; c < 3; c++)
      for (let x = 0; x < 64; x++) {
        let mask = 0;
        for (let j = 0; j < 6; j++) if (x & (1 << j)) mask |= 1 << slots.indexOf(c * 6 + j);
        lut[(axis * 16 + s) * 192 + c * 64 + x] = mask;
      }
  }
const fullMask = (1 << 18) - 1;
function allowed(t, f, l, left, axis) {
  const v = orbit[l * 2048 + f],
    s = v & 15;
  const k = (v >>> 4) * 2187 + twistSym[t * 16 + s],
    d = (pdb[k] || radius + 2) - 1;
  if (d > left) return 0;
  if (d > 7 || left > d + 1) return fullMask;
  const block = k >>> 5,
    prior = (1 << (k & 31)) - 1;
  const id = offsets[block] + bitCount(occupied[block] & prior);
  const mask = down[id] | (left > d ? flat[id] : 0),
    base = (axis * 16 + s) * 192;
  return lut[base + (mask & 63)] | lut[base + 64 + ((mask >>> 6) & 63)] | lut[base + 128 + (mask >>> 12)];
}

const hashMask = (1 << 21) - 1;
const keyPair = new Uint32Array(hashMask + 1);
const stateInfo = new Uint8Array(hashMask + 1),
  toward = new Uint8Array(hashMask + 1);
function slotFor(pair, sp) {
  let x = (Math.imul(pair, 0x9e3779b1) ^ Math.imul(sp, 0x85ebca77)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  let i = (x ^ (x >>> 13)) & hashMask;
  while (keyPair[i] && (keyPair[i] !== pair + 1 || stateInfo[i] >>> 3 !== sp)) i = (i + 1) & hashMask;
  return i;
}
function buildEndgame() {
  const q = new Uint32Array(hashMask + 1);
  const first = slotFor(0, 0);
  keyPair[first] = 1;
  q[0] = first;
  let tail = 1;
  for (let head = 0; head < tail; head++) {
    const i = q[head],
      d = stateInfo[i] & 7;
    if (d === 7) break;
    const p = keyPair[i] - 1,
      a = Math.floor(p / 40320) * 18,
      b = (p % 40320) * 18,
      c = (stateInfo[i] >>> 3) * 18;
    for (const m of halfGroup) {
      const pair = corners[a + m] * 40320 + edges[b + m],
        sp = middle[c + m],
        j = slotFor(pair, sp);
      if (keyPair[j]) continue;
      keyPair[j] = pair + 1;
      stateInfo[j] = sp * 8 + d + 1;
      toward[j] = m - (m % 3) + 2 - (m % 3);
      q[tail++] = j;
    }
  }
}
buildEndgame();

const solved = toFacelets(identity());
function replay(c, path) {
  for (const m of path) c = mul(c, MOVES[m]);
  return c;
}
function valid(c, path) {
  return toFacelets(replay(c, path)) === solved;
}
const nextMoves = Array.from({ length: 7 }, (_, prev) =>
  all.filter((m) => {
    const f = Math.floor(m / 3);
    return f !== prev && f !== prev - 3;
  }),
);
nextMoves[6] = all;
const faceMasks = nextMoves.map((list) => list.reduce((v, m) => v | (1 << m), 0));
const nextHalf = nextMoves.map((list) => list.filter((m) => halfGroup.includes(m)));
const inverse = (m) => m - (m % 3) + 2 - (m % 3);
const asMoves = ROTATIONS.map((g) => all.map((m) => g.faceMap[Math.floor(m / 3)] * 3 + (m % 3)));
function lower(t, f, l) {
  return (pdb[distanceIndex(t, f, l)] || radius + 2) - 1;
}
// Exact canonical phase-one tails. Reverse enumeration starts with a move
// outside the subgroup so that the phase boundary is never counted twice.
const tailDepth = 6,
  tailSlots = (1 << 21) - 1;
const tailKeys = new Uint32Array(tailSlots + 1),
  head = new Int32Array(tailSlots + 1);
const links = new Int32Array(4000000),
  words = new Uint32Array(4000000);
function tailSlot(k) {
  let h = Math.imul(k ^ (k >>> 16), 0x85ebca6b);
  let i = (h ^ (h >>> 13)) & tailSlots;
  while (tailKeys[i] && tailKeys[i] !== k + 1) i = (i + 1) & tailSlots;
  return i;
}
const tailCorners = new Uint8Array(words.length * 4),
  tailEdges = new Uint8Array(words.length * 6);
function buildTails() {
  const cubes = Array.from({ length: tailDepth + 1 }, identity);
  let count = 0;
  function grow(t, f, l, n, prev, word) {
    if (n === tailDepth) {
      const k = (l * 2048 + f) * 2187 + t,
        i = tailSlot(k);
      tailKeys[i] = k + 1;
      links[++count] = head[i];
      head[i] = count;
      words[count] = word;
      for (let i = 0; i < 8; i++) {
        const index = count * 8 + cubes[n].cp[i];
        tailCorners[index >>> 1] |= i << ((index & 1) * 4);
      }
      for (let i = 0; i < 12; i++) {
        const index = count * 12 + cubes[n].ep[i];
        tailEdges[index >>> 1] |= i << ((index & 1) * 4);
      }
      return;
    }
    // Descending enumeration plus head insertion yields a stable path order.
    for (let m = 17; m >= 0; m--) {
      const face = Math.floor(m / 3);
      if (n === 0 ? halfGroup.includes(m) : face === prev || face === prev + 3) continue;
      const curr = cubes[n],
        next = cubes[n + 1],
        turn = MOVES[m];
      for (let i = 0; i < 8; i++) next.cp[i] = curr.cp[turn.cp[i]];
      for (let i = 0; i < 12; i++) next.ep[i] = curr.ep[turn.ep[i]];
      grow(twist[t * 18 + m], flip[f * 18 + m], slice[l * 18 + m], n + 1, face, word * 18 + inverse(m));
    }
  }
  grow(0, 0, solvedSlice, 0, -1, 0);
  if (count >= links.length) throw Error("Tail table capacity");
}
buildTails();

const digit = new Uint8Array(256 * 8);
for (let used = 0; used < 256; used++)
  for (let x = 0; x < 8; x++) digit[used * 8 + x] = bitCount(((1 << x) - 1) & ~used);
function tailRank(p, order, off, len, base) {
  let used = 0,
    r = 0;
  for (let i = 0; i < len - 1; i++) {
    const index = off + i,
      position = (order[index >>> 1] >>> ((index & 1) * 4)) & 15;
    const x = p[position] - base;
    r = r * (len - i) + digit[used * 8 + x];
    used |= 1 << x;
  }
  return r;
}
function projection(c) {
  return [twistCoord(c), flipCoord(c), sliceCoord(c)];
}
const seedKeys = new Uint32Array(310000),
  seedWords = new Uint32Array(310000);
const seedSize = new Uint8Array(seedKeys.length);
let seedCount = 0;
function catalog(c, w, n, prev) {
  if (n >= 2 && !halfGroup.includes((w % 19) - 1)) {
    seedKeys[seedCount] = (sliceCoord(c) * 2048 + flipCoord(c)) * 2187 + twistCoord(c);
    seedWords[seedCount] = w;
    seedSize[seedCount++] = n;
  }
  if (n < 5)
    for (const m of nextMoves[prev]) catalog(mul(MOVES[m], c), w * 19 + m + 1, n + 1, Math.floor(m / 3));
}
catalog(identity(), 0, 0, 6);
if (seedCount > seedSize.length) throw Error("Seed catalog capacity");

// Each instance receives independent quotas. Only the two longest results
// receive the final group-wide refinement. Every accepted path is replayed.
function solve(start, prior = null) {
  // A bounded table descent constructs a valid incumbent without any DFS.
  const safe = prior ?? fallback(start);
  let best = safe;
  if (!best.length) return best;
  const path = [];
  function accept(cand) {
    if (cand.length < best.length && valid(start, cand)) best = cand.slice();
  }
  const variants = [];
  for (const rot of ROTATIONS)
    for (const reverse of [false, true]) {
      const c = transformed(reverse ? inverseCube(start) : start, rot);
      variants.push({ c, back: (p) => unrotateMoves(reverse ? invertSolution(p) : p, rot) });
    }
  let fuel = 0;
  function phase2(cp, ep, sp, rem, prev) {
    if (--fuel < 0) return false;
    if (!cp && !ep && !sp) return true;
    if (!rem || cornerMiddle[cp * 24 + sp] > rem || edgeMiddle[ep * 24 + sp] > rem) return false;
    if (rem <= 7) {
      let i = slotFor(cp * 40320 + ep, sp);
      if (!keyPair[i] || (stateInfo[i] & 7) > rem) return false;
      while (stateInfo[i] & 7) {
        const m = toward[i];
        path.push(m);
        cp = corners[cp * 18 + m];
        ep = edges[ep * 18 + m];
        sp = middle[sp * 18 + m];
        i = slotFor(cp * 40320 + ep, sp);
      }
      return true;
    }
    for (const m of nextHalf[prev]) {
      path.push(m);
      if (phase2(corners[cp * 18 + m], edges[ep * 18 + m], middle[sp * 18 + m], rem - 1, Math.floor(m / 3)))
        return true;
      path.pop();
      if (fuel <= 0) break;
    }
    return false;
  }
  function two(v, pre, quota, maxFirst, maxTotal) {
    const c = pre < 0 ? v.c : mul(MOVES[pre], v.c);
    const extra = Number(pre >= 0),
      root = projection(c);
    fuel = quota;
    path.length = 0;
    function leaf() {
      const endpoint = replay(c, path),
        n = path.length;
      const cap = Math.min(best.length - 1, maxTotal) - extra - n;
      if (
        cap >= 0 &&
        phase2(cornerPermCoord(endpoint), edgePermCoord(endpoint), slicePermCoord(endpoint), cap, 6)
      ) {
        const seq = path.slice();
        if (extra) seq.push(pre);
        accept(v.back(seq));
      }
      path.length = n;
    }
    function visit(t, f, l, left, prev) {
      if (--fuel < 0) return;
      if (left === 0) {
        if (t || f || l !== solvedSlice) return;
        if (prev !== 6 && halfGroup.includes(path[path.length - 1])) return;
        leaf();
        return;
      }
      if (left === tailDepth) {
        const k = (l * 2048 + f) * 2187 + t;
        const slot = tailSlot(k),
          prefix = path.length;
        if (!head[slot]) return;
        let cc;
        for (let j = head[slot]; j && fuel > 0; j = links[j]) {
          const first = words[j] % 18;
          if (!(faceMasks[prev] & (1 << first))) continue;
          if (!cc) cc = replay(c, path);
          const sp = tailRank(cc.ep, tailEdges, j * 12 + 8, 4, 8);
          const cp = tailRank(cc.cp, tailCorners, j * 8, 8, 0);
          const cap = Math.min(best.length - 1, maxTotal) - extra - prefix - tailDepth;
          --fuel;
          if (cornerMiddle[cp * 24 + sp] > cap) continue;
          const ep = tailRank(cc.ep, tailEdges, j * 12, 8, 0);
          if (phase2(cp, ep, sp, cap, 6)) {
            const seq = path.slice(0, prefix);
            let w = words[j];
            for (let z = 0; z < tailDepth; z++) {
              seq.push(w % 18);
              w = Math.floor(w / 18);
            }
            seq.push(...path.slice(prefix));
            if (extra) seq.push(pre);
            accept(v.back(seq));
          }
          path.length = prefix;
        }
        return;
      }
      let mask = allowed(t, f, l, left, 0) & faceMasks[prev];
      while (mask) {
        const bit = mask & -mask,
          m = 31 - Math.clz32(bit);
        mask ^= bit;
        path.push(m);
        visit(twist[t * 18 + m], flip[f * 18 + m], slice[l * 18 + m], left - 1, Math.floor(m / 3));
        path.pop();
        if (fuel <= 0) break;
      }
    }
    for (let d = lower(...root); d <= maxFirst && d + extra < best.length && fuel > 0; d++)
      visit(...root, d, 6);
  }
  if (!prior) {
    for (const v of variants) two(v, -1, 360000, 14, 23);
    for (const pre of [3, 5, 6, 8, 12, 14, 15, 17]) for (const v of variants) two(v, pre, 64000, 12, 20);
    for (const v of variants) {
      // Rank far-side premoves by premove length plus the admissible residual distance.
      const buckets = Array.from({ length: 14 }, () => []);
      const ts = new Uint16Array(2187),
        fs = new Uint16Array(2048),
        ls = new Uint16Array(495);
      for (let i = 0; i < 2187; i++) ts[i] = twistCoord(mul(cubeForTwist(i), v.c));
      for (let i = 0; i < 2048; i++) fs[i] = flipCoord(mul(cubeForFlip(i), v.c));
      for (let i = 0; i < 495; i++) ls[i] = sliceCoord(mul(cubeForSlice(i), v.c));
      for (let j = 0; j < seedCount; j++) {
        const k = seedKeys[j],
          a = Math.floor(k / 2187);
        const cost = seedSize[j] + lower(ts[k - a * 2187], fs[a & 2047], ls[a >>> 11]);
        if (cost < 14 && buckets[cost].length < 12000) buckets[cost].push(seedWords[j]);
      }
      let bank = 750000;
      for (const bucket of buckets) {
        for (let word of bucket) {
          const pre = [];
          while (word) {
            pre.push((word % 19) - 1);
            word = Math.floor(word / 19);
          }
          const cost = pre.length,
            c = mul(replay(identity(), pre), v.c);
          const x = { c, back: (q) => v.back([...q, ...pre]) };
          const share = Math.min(bank, 5000);
          two(x, -1, share, lower(...projection(c)) + 2, Math.min(18, best.length - 1) - cost);
          bank -= share - Math.max(0, fuel);
          if (bank <= 0) break;
        }
        if (bank <= 0) break;
      }
    }
  }
  // Search a bounded beam in the full move group, then try to finish the most promising prefixes.
  function refine(reverse, quota) {
    const c = reverse ? inverseCube(start) : start;
    const frames = ROTATIONS.map((g) => transformed(c, g));
    let frontier = [{ a: frames.flatMap(projection), seq: [], prev: 6 }];
    const bound = best.length - 1;
    let bank = quota;
    function finish(a, b, d, e, f, g, h, i, j, left, prev) {
      if (--fuel < 0) return false;
      if (!a && !b && d === solvedSlice) {
        const cc = replay(c, path);
        if (phase2(cornerPermCoord(cc), edgePermCoord(cc), slicePermCoord(cc), left, 6)) return true;
      }
      if (!left) return false;
      let mask = faceMasks[prev] & allowed(a, b, d, left, 0);
      if (mask) mask &= allowed(e, f, g, left, 1);
      if (mask) mask &= allowed(h, i, j, left, 2);
      while (mask && fuel > 0) {
        const bit = mask & -mask,
          m = 31 - Math.clz32(bit);
        mask ^= bit;
        const p = asMoves[1][m],
          q = asMoves[2][m];
        path.push(m);
        if (
          finish(
            twist[a * 18 + m],
            flip[b * 18 + m],
            slice[d * 18 + m],
            twist[e * 18 + p],
            flip[f * 18 + p],
            slice[g * 18 + p],
            twist[h * 18 + q],
            flip[i * 18 + q],
            slice[j * 18 + q],
            left - 1,
            Math.floor(m / 3),
          )
        )
          return true;
        path.pop();
      }
      return false;
    }
    for (let depth = 1; depth <= 8 && depth <= bound; depth++) {
      const buckets = Array.from({ length: 301 }, () => []);
      for (let k = 0; k < frontier.length; k++) {
        const { a, prev } = frontier[k];
        for (const m of nextMoves[prev]) {
          let score = 0,
            high = 0;
          for (let ax = 0; ax < 3; ax++) {
            const p = asMoves[ax][m],
              x = ax * 3;
            const d = lower(twist[a[x] * 18 + p], flip[a[x + 1] * 18 + p], slice[a[x + 2] * 18 + p]);
            score += d * d;
            high = Math.max(high, d);
          }
          if (high + depth <= bound) buckets[score].push(k * 18 + m);
        }
      }
      const children = [],
        seen = new Set();
      for (const group of buckets) {
        for (const code of group) {
          const par = frontier[Math.floor(code / 18)],
            m = code % 18,
            a = [];
          for (let ax = 0; ax < 3; ax++) {
            const p = asMoves[ax][m],
              x = ax * 3;
            a.push(twist[par.a[x] * 18 + p], flip[par.a[x + 1] * 18 + p], slice[par.a[x + 2] * 18 + p]);
          }
          let hash = 0;
          for (const z of a) hash = (Math.imul(hash, 16777619) ^ z) | 0;
          if (seen.has(hash)) continue;
          seen.add(hash);
          const seq = [...par.seq, m],
            prev = Math.floor(m / 3);
          if (depth >= 4 && children.length < 500 && bank > 0) {
            path.length = 0;
            path.push(...seq);
            const share = Math.min(bank, depth < 6 ? 650 : 2000);
            fuel = share;
            if (finish(...a, bound - depth, prev)) {
              accept(reverse ? invertSolution(path) : path);
              if (best.length <= bound) return;
            }
            bank -= share - Math.max(fuel, 0);
          }
          children.push({ a, seq, prev });
          if (children.length === 1100) break;
        }
        if (children.length === 1100) break;
      }
      frontier = children;
    }
  }
  if (prior) {
    refine(false, 2600000);
    refine(true, 2600000);
  }
  return valid(start, best) ? best : safe;
}
const input = process.env.MAKEFUN_INPUT_DIR || "/input";
const output = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const jobs = [];
function writeSolution(id, seq) {
  mkdirSync(join(output, id), { recursive: true });
  writeFileSync(
    join(output, id, "solution.txt"),
    seq.map((m) => letters[Math.floor(m / 3)] + ["", "2", "'"][m % 3]).join(" ") + "\n",
  );
}
for (const id of readdirSync(input).sort()) {
  const start = fromFacelets(readFileSync(join(input, id, "cube.txt"), "utf8").trim());
  const seq = solve(start);
  writeSolution(id, seq);
  jobs.push({ id, start, seq });
}
jobs.sort((a, b) => b.seq.length - a.seq.length);
for (const job of jobs.slice(0, 2)) {
  if (job.seq.length < 16) continue;
  writeSolution(job.id, solve(job.start, job.seq));
}
