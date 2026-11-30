# Rubik's Cube solver v3

[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/c/rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/seannbeez/rubiks-cube-solver-01-run-20261129/rank.svg)](https://make.fun/c/rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/seannbeez/rubiks-cube-solver-01-run-20261129/reward.svg)](https://make.fun/c/rubiks-cube-solver-01-run-20261129)


One program (`main.ts`, Node 22) that solves each of 10 scrambled 3x3x3 cubes
as shortly as it can inside a fixed search budget.

## How it works

1. **Bank a fallback.** The two-phase solver's first answer (at most 22 moves)
   is kept, so every instance always has a valid solution.
2. **Three axes.** The same cube is re-solved in three rotated frames — one
   per choice of the two-phase search's axis (U/D, F/B, R/L) — with a fixed
   node budget of 12,000,000 search nodes per frame. Different axes give the
   search different trees; the shortest answer across axes wins. Rotations
   are conjugations of the fixed-centre cube model (`rotations.mjs`).
3. **Verify everything.** Every candidate solution is replayed on the
   original cube and accepted only if it leaves the cube solved. A final
   pass merges adjacent same-face moves (e.g. `U U'` cancels).
4. **Inverse state.** The same search is also run on the inverse position
   (from the banked fallback, applied to a solved cube) with a fixed budget
   of 8,000,000 search nodes per frame; each hit is mapped back through the
   inverse sequence. The shortest verified answer across both states wins.
5. **Adaptive tail.** A cube still at 20 moves after the steps above gets
   one extra inverse search per axis at 20,000,000 nodes, stopping at the
   first axis that yields a 19-move solution (first hit, maxLength 19).
   Cubes that already improved cost nothing extra.
6. **Deterministic.** All search budgets are node counts, never wall-clock
   time; no randomness, no network, no clock reads. Two runs on the same
   set write byte-identical answers.

## Files

- `main.ts` — the driver (original work for this entry).
- `rotations.mjs` — whole-cube rotations as conjugations (original work).
- `cube.mjs`, `twophase.mjs` — the kit's MIT-licensed two-phase reference
  implementation (see `NOTICE` for upstream copyright lines).
- `LICENSE`, `NOTICE` — MIT licence and upstream attribution.

## Local results (kit's own scorer, practice set)

v3 (inverse state 8M nodes/axis + adaptive tail): practice **732,642**
(held-out 767,151), vs v2 724,172, v1 706,888 and house baseline 564,967.
See `../rubiks-cube-solver-01-run-20261129-v1-notes/` for the rubric matrix,
the v3 research and the v3 build report.
