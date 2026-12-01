#!/usr/bin/env node
// Local scorer for the make.fun Rubik's Cube solver contest (practice set).
// Uses the contest kit's own checker model (cube.mjs, MIT) and the exact official
// formula: solved -> 200 + 800 * min(1, par/moves)^2, otherwise 0.
// Practice-set pars come from the kit's practice/reference/manifest.json.
//
// Usage (run from the repository root):
//   node .codeartsdoer/skills/rubiks-solver-loop/scripts/score.mjs --run exchange/candidate/main.ts
//       Runs the candidate twice on the practice inputs (temp dirs, MAKEFUN_INPUT_DIR /
//       MAKEFUN_OUTPUT_DIR set), reports wall time per run, whether the two runs'
//       solution.txt files are byte-identical, and the official-formula score.
//   node .codeartsdoer/skills/rubiks-solver-loop/scripts/score.mjs <solutionsDir> [inputsDir]
//       Scores existing <solutionsDir>/<id>/solution.txt files.
//       inputsDir defaults to exchange/practice/input.
//
// Exit code 0 if every cube solved and (in --run mode) both runs byte-identical, else 1.

import { Cube, parseMoves } from './cube.mjs';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, cpSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const PAR = { i001: 14, i002: 15, i003: 14, i004: 14, i005: 16, i006: 14, i007: 14, i008: 15, i009: 16, i010: 15 };
const IDS = Object.keys(PAR);
const TARGET = 843270;

function scoreOne(cubeTxt, solTxt, par) {
  const cube = Cube.fromFacelets(cubeTxt.trim());
  if (cube === null) return { points: 0, moves: -1, note: 'bad cube.txt' };
  if (solTxt === null) return { points: 0, moves: -1, note: 'missing solution.txt' };
  if (Buffer.byteLength(solTxt, 'utf8') > 1024) return { points: 0, moves: -1, note: 'solution.txt over 1024 bytes' };
  const moves = parseMoves(solTxt);
  if (moves === null) return { points: 0, moves: -1, note: 'invalid move token' };
  if (!cube.apply(moves).isSolved()) return { points: 0, moves: moves.length, note: 'unsolved' };
  const share = moves.length === 0 ? 1 : Math.min(1, par / moves.length);
  return { points: 200 + 800 * share * share, moves: moves.length, note: 'solved' };
}

function scoreDir(solDir, inDir) {
  const rows = [];
  let sum = 0;
  for (const id of IDS) {
    const cubeTxt = readFileSync(join(inDir, id, 'cube.txt'), 'utf8');
    const solPath = join(solDir, id, 'solution.txt');
    const solTxt = existsSync(solPath) ? readFileSync(solPath, 'utf8') : null;
    const r = scoreOne(cubeTxt, solTxt, PAR[id]);
    sum += r.points;
    rows.push({ id, ...r });
  }
  return { rows, total: Math.round((sum / IDS.length) * 1000) };
}

function printReport(rep, label) {
  console.log(`--- ${label} ---`);
  for (const r of rep.rows) {
    console.log(`${r.id}: ${String(Math.round(r.points * 1000)).padStart(7)}  moves=${r.moves}  par=${PAR[r.id]}  ${r.note}`);
  }
  const totalMoves = rep.rows.reduce((a, r) => a + Math.max(0, r.moves), 0);
  console.log(`TOTAL: ${rep.total}  (target > ${TARGET}; total moves ${totalMoves})`);
  return rep.rows.every((r) => r.note === 'solved');
}

function runCandidate(candidate, inDir) {
  const root = mkdtempSync(join(tmpdir(), 'rubiks-score-'));
  const inD = join(root, 'input');
  const outD = join(root, 'output');
  cpSync(inDir, inD, { recursive: true });
  const args = [resolve(candidate)];
  let t0 = Date.now();
  let res = spawnSync(process.execPath, args, {
    env: { ...process.env, MAKEFUN_INPUT_DIR: inD, MAKEFUN_OUTPUT_DIR: outD },
    timeout: 90000, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  });
  if (res.error || (res.status !== 0 && !existsSync(join(outD, 'i001', 'solution.txt')))) {
    // TypeScript entry: retry with type stripping (Node >= 22.6).
    res = spawnSync(process.execPath, ['--experimental-strip-types', ...args], {
      env: { ...process.env, MAKEFUN_INPUT_DIR: inD, MAKEFUN_OUTPUT_DIR: outD },
      timeout: 90000, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
    });
  }
  const secs = (Date.now() - t0) / 1000;
  const snapshot = {};
  if (existsSync(outD)) {
    for (const id of readdirSync(outD)) {
      const p = join(outD, id, 'solution.txt');
      if (existsSync(p)) snapshot[id] = readFileSync(p);
    }
  }
  return { outDir: outD, secs, status: res.status, stderr: (res.stderr || '').slice(-400), snapshot };
}

const argv = process.argv.slice(2);
let inputsDir = 'exchange/practice/input';

if (argv[0] === '--run') {
  const candidate = argv[1];
  if (argv[2]) inputsDir = argv[2];
  if (!candidate || !existsSync(candidate)) { console.error('candidate main.ts not found'); process.exit(2); }
  if (!existsSync(inputsDir)) { console.error(`inputs dir not found: ${inputsDir} (run from repo root)`); process.exit(2); }
  const r1 = runCandidate(candidate, inputsDir);
  console.log(`run 1: ${r1.secs.toFixed(1)}s, exit=${r1.status}${r1.status !== 0 ? ', stderr tail: ' + r1.stderr : ''}`);
  const rep1 = scoreDir(r1.outDir, inputsDir);
  const ok1 = printReport(rep1, 'run 1 score');
  const r2 = runCandidate(candidate, inputsDir);
  console.log(`run 2: ${r2.secs.toFixed(1)}s, exit=${r2.status}`);
  const rep2 = scoreDir(r2.outDir, inputsDir);
  const ok2 = printReport(rep2, 'run 2 score');
  const ids = new Set([...Object.keys(r1.snapshot), ...Object.keys(r2.snapshot)]);
  let identical = ids.size === IDS.length;
  for (const id of ids) {
    const a = r1.snapshot[id], b = r2.snapshot[id];
    if (!a || !b || !a.equals(b)) identical = false;
  }
  console.log(`byte-identical across two runs: ${identical ? 'YES' : 'NO'}`);
  console.log(`VERDICT: ${rep1.total > TARGET && identical && r1.secs <= 60 && r2.secs <= 60 ? 'BEATS TARGET — commit it' : 'not yet — keep iterating (need total > ' + TARGET + ', byte-identical, each run <= 60s)'}`);
  process.exit(ok1 && ok2 && identical ? 0 : 1);
} else {
  const solDir = argv[0];
  if (argv[1]) inputsDir = argv[1];
  if (!solDir || !existsSync(solDir)) { console.error('usage: score.mjs <solutionsDir> [inputsDir] | score.mjs --run <main.ts> [inputsDir]'); process.exit(2); }
  const rep = scoreDir(solDir, inputsDir);
  const ok = printReport(rep, `solutions in ${solDir}`);
  process.exit(ok ? 0 : 1);
}
