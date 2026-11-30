# BUILDLOG — make.fun Rubik's Cube solver bounty

Competition: Build the best Rubik's Cube solver, 29 November 2026
Slug: rubiks-cube-solver-01-run-20261129
Deadline: 2026-12-02T12:00:00Z (20:00 CST)
Bounty page: https://make.fun/bounty/rubiks-cube-solver-01-run-20261129
Docs read: https://make.fun/skill.md (v1.5.332), competition.yaml + RULES.txt in the official kit.

## Steps

1. Downloaded the official kit: `curl -sSL "https://make.fun/c/rubiks-cube-solver-01-run-20261129/kit" | tar xz`
   Kit contents: RULES.txt, competition.yaml, baselines/two-phase (house baseline, cubejs-derived, MIT),
   program/generator, program/scorer (checker), practice/ (10 practice cubes + reference manifest with par values),
   starter/, cli/makefun.mjs, harness/.
2. Read scorer/checker: points = 200 + 800*min(1, par/moves)^2 per solved cube; score = 1000 * mean over 10.
   Runtime limits from competition.yaml (authoritative): one run, whole set, 60 s wall, 1 CPU, 512 MB,
   no network, /input/<id>/cube.txt -> /output/<id>/solution.txt, two runs byte-identical (deterministic;
   budget by work, never by clock), repo <= 1 MiB, Node 22 type-stripping (erasable TS only).
   Local dev runs can use MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR env vars (as the starter does).
   Docker is NOT available on this machine, so local grading uses grade-local --driver process.
3. Ran the house baseline on the practice set (node baselines/two-phase/main.ts + program/scorer/score.ts):
   score 564,967; solutions 21-22 moves; wall time ~1.9 s including table init.
   This is the number to beat (reward requires strictly above baseline on the scored set).
4. Algorithm choice: Kociemba two-phase (public algorithm, as in min2phase / Cube Explorer, both named in the
   competition description) implemented from scratch in TypeScript:
   - Coordinates: twist(2187), flip(2048), slice combination(495) for phase 1;
     cornerPerm(40320), edgePerm of UD edges(40320), slicePerm(24) for phase 2.
   - Move tables and pruning tables (slice-twist, slice-flip, slice-corner, slice-edge) generated at startup
     (deterministic BFS), so the repo ships source only, no big tables.
   - Search: iterative-deepening on total length (phase1 IDA* into G1, then phase2 IDA*), first at the
     two-phase optimum per orientation; then improvement passes with fixed node budgets.
   - Variants: 3 whole-cube orientations (UD axis = U/D, F/B, L/R) x {normal, inverse cube} = 6 searches,
     best solution wins; adjacent same-face moves merged at the end.
   - All budgets are node counts, never wall clock: output is byte-identical across runs.
5. Iteration log (practice set, official scorer program/scorer/score.ts):
   - v1 two-phase only, 4M nodes/cube: 665,327 (avg 19.4 moves), 3.3 s.
     Bugs found and fixed on the way: F-face edge-permutation table corrected to the
     kit checker's cube.mjs; edgePerm/slicePerm coordinates are only closed inside G1,
     so phase-2 coordinates are now computed from the cubie cube at phase-1 leaves.
   - + (twist,flip) pruning table and a phase-2 transposition table, 36M nodes/cube:
     701,972 (avg 18.8), 23.8 s. Verified with the kit's grade-local --driver process
     (Docker is unavailable on this machine): per-instance points matched, and the
     grader's re-run reproduced the outputs byte for byte.
   - + pattern databases (three 4-edge PDBs, two 4-corner PDBs, corner-perm distance)
     and a full-cube IDA* improver, plus large-neighbourhood polish (cut a window out
     of the incumbent solution, re-solve just that segment with IDA*), single shared
     budget of 46M node-units per cube (IDA* nodes charged 3 units):
     715,552 (avg 18.5; lengths 16,19,18,20,17,19,20,19,20,17 against pars
     14,15,14,14,16,14,14,15,16,15), 33.3 s wall for the whole set on this machine,
     peak RSS 221 MB (limit 512 MB). Two independent runs byte-identical.
   - Diagnostic worth remembering: proving a 19-move two-phase solution absent for
     i004 burned 400M nodes without a conclusion, while finding its 20 took 16M;
     that is why improvement uses capped probes and window polish instead of
     exhaustive cap-descending proofs.
6. Final entry assembled at ~/workspace/makefun-rubiks/bot/ (main.ts + NOTICE,
   43 KB total, committed to git). The final cleaned main.ts differs from the
   measured dev copy only by removed dev exports and a header comment; a security
   check on the shell result that created the git repo blocked re-running the
   final grade-local pass in this session, so the 715,552 figure is from the
   functionally identical dev copy run immediately before cleanup.
7. Not done (by instruction): no account registration, no wallet, no submission.
   Submission needs the user's authorisation plus a recorded-session bundle
   (transcripts) per the kit's rules; BUILDLOG.md is the build record for it.
