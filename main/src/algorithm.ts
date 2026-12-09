// The input hold and notation normalization are copied unchanged from FTO-alg-finder.
import { resolveInputAlgorithm, invertInputAlgorithm } from "./rotation.ts";
import { FACES, applyMove } from "./simulator/puzzle.js";
import { DEFAULT_CIF_FRAME } from "./simulator/orientation.js";

export function parseAlgorithm(input: string, inverse = false, size = 3) {
  const resolved = inverse
    ? invertInputAlgorithm(input)
    : resolveInputAlgorithm(input);
  return resolved
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => {
      const match = /^(\d+)?(BR|BL|[UDFRLB]|br|bl|[udfrlb])(w|s)?(['2]?)$/.exec(
        token,
      );
      if (!match) throw new Error(`Invalid move: ${token}`);
      const [, prefix, face, suffix, inverse] = match;
      const wide =
        face === face.toLowerCase() ||
        suffix === "w" ||
        (!!prefix && Number(prefix) > 1 && suffix !== "s");
      const depth = prefix ? Number(prefix) : 1;
      if (
        depth < 1 ||
        depth > size ||
        (wide && size < 2) ||
        (suffix === "s" && size < 3)
      )
        throw new Error(`${token} is unavailable on ${size}×${size}`);
      return {
        normal: [
          ...DEFAULT_CIF_FRAME.normals[
            FACES.findIndex((f) => f.name === face.toUpperCase())
          ],
        ],
        layer: "slice",
        depth: suffix === "s" ? 2 : wide ? 1 : depth,
        count: wide ? Math.min(prefix ? depth : 2, size) : 1,
        dir: inverse ? -1 : 1,
        name: token,
      };
    });
}
export function execute(state, input, inverse = false, size = 3) {
  return parseAlgorithm(input, inverse, size).reduce(applyMove, state);
}
