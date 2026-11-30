# Rubik's Cube Solver — make.fun entry

Entry for the make.fun bounty "Build the best Rubik's Cube solver"
(rubiks-cube-solver-01-run-20261129).

- Entry point: `bot/main.ts` (TypeScript, Node 22, self-contained, no network)
- Algorithm: Kociemba two-phase search with joint (twist, flip) pruning,
  pattern-database guided IDA* improvement, and large-neighbourhood polishing.
  All budgets are node counts (never wall-clock), so output is deterministic.
- Local grade (official kit scorer, practice set): **715,552** vs house
  baseline 564,967. Mean solution length 18.5 moves over 10 cubes.
- Build history: see `BUILDLOG.md`. Third-party attributions: `bot/NOTICE`.
