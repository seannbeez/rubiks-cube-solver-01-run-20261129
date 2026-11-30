// Rubik's Cube solver v3 — three-axis two-phase search + inverse state +
// adaptive tail.
//
// Strategy (all deterministic, budgeted by search-node count, never by clock):
//   1. Bank a guaranteed solution with the two-phase solver's first answer
//      (at most 22 moves), exactly as the kit's reference driver does.
//   2. Re-solve the same cube in three rotated frames — one per choice of the
//      phase-1 axis (U/D, F/B, R/L) — with a fixed node budget each, keeping
//      the shortest solution found. Different axes give the two-phase search
//      different trees, and the minimum across axes is consistently 1-3 moves
//      shorter than the single-axis answer.
//   3. Inverse state (min2phase's second delta): apply the banked fallback
//      solution to a solved cube to get the inverse position C^-1, and run
//      the same three-axis search on it at a smaller node budget. A solution
//      T of C^-1 maps back to a solution T^-1 of C, and the inverse search
//      tree differs, so it sometimes finds a shorter answer the original
//      search misses (measured: i006 20->19, i010 20->17 on practice).
//   4. Adaptive tail: only a cube still at 20 moves after steps 1-3 gets
//      one extra inverse search per axis at a larger node budget, stopping
//      at the first axis that yields a 19 (first:true, maxLength 19). The
//      tail costs nothing on cubes that already improved, and it is the
//      only two-phase variant measured to move the worst cubes at all
//      (i006/i007 20->19 on practice).
//   5. Every candidate is verified by replaying it on the original cube
//      before it is accepted; a candidate that does not solve the cube is
//      discarded. A canonicalisation pass merges adjacent same-face moves.
//   6. The answer written is always the shortest verified solution found
//      (the banked fallback at worst), so every instance is answered.
//
// The two-phase engine (twophase.mjs) and cubie model (cube.mjs) are the
// kit's MIT-licensed reference implementation (see NOTICE); rotations.mjs
// and this driver are original work for this entry.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { initTables, solve } from './twophase.mjs';
import { ROTATIONS, rotationData, conjString, mapMovesBack, invertMoves } from './rotations.mjs';

/** Node budget spent on each rotated-frame search (fixed count, deterministic). */
const NODES_PER_AXIS = 12000000;
/** Node budget spent on each rotated-frame search of the inverse state. */
const NODES_PER_AXIS_INVERSE = 8000000;
/** Node budget per axis for the adaptive tail's extra inverse search. */
const TAIL_NODES_PER_AXIS_INVERSE = 20000000;
/** Longest solution the tail search may return (a 19 beats a 20). */
const TAIL_MAX_LENGTH = 19;
/** The tail runs only on cubes still stuck at this length after the base search. */
const TAIL_TRIGGER_LENGTH = 20;
/** Longest solution the improvement search may return. */
const IMPROVE_MAX_LENGTH = 21;
/** Longest solution the banked fallback search may return. */
const FALLBACK_MAX_LENGTH = 22;

/** One rotation per phase-1 axis: the face that sits on top in that frame. */
function axisRepresentatives() {
  const reps = new Map();
  for (const R of ROTATIONS) {
    const d = rotationData(R);
    const top = d.faceMap['U'];
    const axis = top === 'U' || top === 'D' ? 'UD' : top === 'F' || top === 'B' ? 'FB' : 'RL';
    if (!reps.has(axis)) reps.set(axis, d);
  }
  return [...reps.values()];
}

/** Merge adjacent moves of the same face (U U -> U2, U U' -> gone, ...). */
function canonicalise(moves) {
  const out = [];
  for (const m of moves) {
    const face = (m / 3) | 0;
    const quarters = (m % 3) + 1;
    const top = out[out.length - 1];
    if (top !== undefined && ((top / 3) | 0) === face) {
      const total = ((top % 3) + 1 + quarters) % 4;
      out.pop();
      if (total !== 0) out.push(face * 3 + (total - 1));
    } else {
      out.push(m);
    }
  }
  return out;
}

/** Shortest verified solution for one cube, or null when none was found. */
function solveCube(facelets, axes) {
  const cube = Cube.fromFacelets(facelets);
  if (cube === null) return null;
  let best = null;
  const consider = (moves) => {
    if (moves === null) return;
    if (moves.length === 0 && !cube.isSolved()) return;
    if (best !== null && moves.length >= best.length) return;
    if (!cube.clone().apply(moves).isSolved()) return;
    best = moves;
  };
  // 1. Bank the fallback first: the reference solver's first answer (<=22).
  // Keep the fallback moves: applying them to a solved cube gives the
  // inverse position C^-1, which step 3 searches.
  const fallback = solve(cube, { maxLength: FALLBACK_MAX_LENGTH, first: true }).moves;
  consider(fallback);
  // 2. Improve: one deep search per axis, keeping the shortest verified answer.
  for (const d of axes) {
    const rotated = Cube.fromFacelets(conjString(facelets, d));
    if (rotated === null) continue;
    const found = solve(rotated, {
      maxLength: IMPROVE_MAX_LENGTH,
      nodes: NODES_PER_AXIS,
      first: false,
    }).moves;
    if (found !== null) consider(mapMovesBack(found, d));
  }
  // 3. Inverse state: search C^-1 in the same three frames at a smaller
  // budget; a solution T of C^-1 maps back to T^-1, a solution of C.
  let invFacelets = null;
  if (fallback !== null) {
    invFacelets = new Cube().apply(fallback).toFacelets();
    for (const d of axes) {
      const rotated = Cube.fromFacelets(conjString(invFacelets, d));
      if (rotated === null) continue;
      const found = solve(rotated, {
        maxLength: IMPROVE_MAX_LENGTH,
        nodes: NODES_PER_AXIS_INVERSE,
        first: false,
      }).moves;
      if (found !== null) consider(invertMoves(mapMovesBack(found, d)));
    }
  }
  // 4. Adaptive tail: only a cube still at 20 moves after the base search
  // gets one extra inverse search per axis at a larger budget, stopping at
  // the first axis that yields a 19. Every hit goes through consider(),
  // so only replay-verified improvements are kept.
  if (fallback !== null && invFacelets !== null && best !== null && best.length === TAIL_TRIGGER_LENGTH) {
    for (const d of axes) {
      if (best.length < TAIL_TRIGGER_LENGTH) break;
      const rotated = Cube.fromFacelets(conjString(invFacelets, d));
      if (rotated === null) continue;
      const found = solve(rotated, {
        maxLength: TAIL_MAX_LENGTH,
        nodes: TAIL_NODES_PER_AXIS_INVERSE,
        first: true,
      }).moves;
      if (found !== null) consider(invertMoves(mapMovesBack(found, d)));
    }
  }
  if (best === null) return null;
  // 5. Canonicalise (merge adjacent same-face moves) if it shortens, verified.
  const short = canonicalise(best);
  if (short.length < best.length && cube.clone().apply(short).isSolved()) return short;
  return best;
}

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

initTables();
const axes = axisRepresentatives();
for (const id of readdirSync(I).sort()) {
  let text = '';
  try {
    const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
    const moves = solveCube(facelets, axes);
    text = (moves ?? []).map(moveName).join(' ');
  } catch {
    text = '';
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), text + '\n');
}
