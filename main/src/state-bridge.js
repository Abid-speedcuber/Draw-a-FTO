import * as THREE from "three";
import { FACES, centroid, solvedState } from "./simulator/puzzle.js";
import { DEFAULT_CIF_FRAME } from "./simulator/orientation.js";
const logicalFaces = ["U", "F", "BR", "BL", "D", "B", "R", "L"];
const key = (point) => point.map((n) => Math.round(n * 1e6)).join(",");
// poly3dlib uses face-up coordinates and inradius 1. The simulator uses an
// integer octahedral lattice. Align their CIF up/front basis, then scale.
export function createStateBridge(slotCenters) {
  const up = new THREE.Vector3(...DEFAULT_CIF_FRAME.normals[0]).normalize();
  const front = new THREE.Vector3(...DEFAULT_CIF_FRAME.normals[2]).normalize();
  front.addScaledVector(up, -front.dot(up)).normalize();
  const right = up.clone().cross(front).normalize();
  const slots = new Map(
    slotCenters.map(({ facelet, point: [x, y, z] }) => {
      const p = right
        .clone()
        .multiplyScalar(x)
        .addScaledVector(up, y)
        .addScaledVector(front, z)
        .multiplyScalar(Math.sqrt(3));
      return [key(p.toArray()), facelet];
    }),
  );
  const colorMap = FACES.map((face) =>
    logicalFaces.findIndex((name) =>
      DEFAULT_CIF_FRAME.normals[FACES.findIndex((f) => f.name === name)].every(
        (v, i) => v === face.normal[i],
      ),
    ),
  );
  const faceletFor = (sticker) => slots.get(key(centroid(sticker.vertices)));
  if (
    new Set(solvedState(3).map(faceletFor)).size !== 72 ||
    solvedState(3).some((s) => faceletFor(s) === undefined)
  )
    throw new Error("FTO diagram geometry does not match the simulator");
  return {
    faceletFor,
    frame(state, colors, custom) {
      const palette = logicalFaces.map((_, i) => colors[colorMap.indexOf(i)]);
      palette.push("#050505");
      const facelets = new Array(72);
      for (const s of state) {
        let color = colorMap[s.color];
        if (custom && s.fill) {
          color = palette.indexOf(s.fill);
          if (color < 0) {
            color = palette.length;
            palette.push(s.fill);
          }
        }
        facelets[faceletFor(s)] = color;
      }
      return { facelets, palette };
    },
  };
}
