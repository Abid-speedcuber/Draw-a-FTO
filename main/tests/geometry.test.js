import test from "node:test";
import assert from "node:assert/strict";
import { solvedState, signature } from "../src/simulator/puzzle.js";
import { execute, parseAlgorithm } from "../src/algorithm.ts";
import { resolveInputAlgorithm } from "../src/rotation.ts";
test("all six sizes have exact triangular face grids and invertible turns", () => {
  for (let size = 1; size <= 6; size++) {
    const solved = solvedState(size);
    assert.equal(solved.length, 8 * size * size);
    const alg = size === 1 ? "R U F" : "R U F BR BL D L B r";
    assert.equal(
      signature(execute(execute(solved, alg, false, size), alg, true, size)),
      signature(solved),
    );
  }
});
test("copied notation accepts aliases, slices and absolute input holds", () => {
  assert.equal(resolveInputAlgorithm("{U,F} Rw M R’"), "r Rs' R'");
  for (const move of ["Rs", "Us", "Fs", "Ls", "M", "E", "S", "N", "Rw", "BRw"])
    assert.ok(parseAlgorithm(move).length);
  assert.equal(
    signature(execute(solvedState(3), "Rs")),
    signature(execute(solvedState(3), "r R'")),
  );
  assert.throws(() => parseAlgorithm("bad input"));
  assert.throws(() => parseAlgorithm("{U,D} R"));
  assert.throws(() => parseAlgorithm("r", false, 1));
});

test("numbered wide moves match the alg finder", () => {
  assert.equal(
    signature(execute(solvedState(3), "2R")),
    signature(execute(solvedState(3), "r")),
  );
});
