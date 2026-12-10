import ClipperLib from "clipper-lib";
import { optimize } from "svgo/browser";

const { Clipper, ClipperOffset, ClipType, PolyType, PolyFillType, JoinType, EndType } = ClipperLib;
const nonzero = PolyFillType.pftNonZero;
const unitsPerPixel = 1000;
const negligibleArea = 0.05 * unitsPerPixel ** 2;

function outline(node) {
  // The renderers emit polygons and compound paths made of absolute M/L/Z commands.
  const contours = node.name === "polygon"
    ? [node.attributes.points]
    : node.name === "path" && /^M[\dEe.,+\-\sMLZ]+$/.test(node.attributes.d)
      ? node.attributes.d.split("M").slice(1)
      : [];
  if (!contours.length) return null;
  return contours.map((contour) =>
    contour.replace(/Z$/, "").trim().split(/[L\s]+/).map((point) => {
      const [x, y] = point.split(",").map(Number);
      return { X: Math.round(x * unitsPerPixel), Y: Math.round(y * unitsPerPixel) };
    }),
  );
}

function clip(subject, type, coverage = []) {
  const clipper = new Clipper();
  const result = [];
  if (!clipper.AddPaths(subject, PolyType.ptSubject, true)) return result;
  clipper.AddPaths(coverage, PolyType.ptClip, true);
  return clipper.Execute(type, result, nonzero, nonzero) ? result : null;
}

function insetCoverage(coverage) {
  const offset = new ClipperOffset();
  const inset = [];
  offset.AddPaths(coverage, JoinType.jtMiter, EndType.etClosedPolygon);
  // Keep geometry near an opaque edge where antialiasing could show through.
  offset.Execute(inset, -unitsPerPixel);
  return inset;
}

const removeOccludedGeometry = {
  name: "removeOccludedGeometry",
  fn(root) {
    const svg = root.children.find((node) => node.name === "svg");
    if (!svg) return;
    const [, , width, height] = svg.attributes.viewBox.split(" ").map((n) => Number(n) * unitsPerPixel);
    const viewport = [[{ X: 0, Y: 0 }, { X: width, Y: 0 }, { X: width, Y: height }, { X: 0, Y: height }]];
    let coverage = [];
    const hidden = new Set();
    // Walk the SVG in reverse painter order and use only fully opaque geometry
    // as cover. Resolve each compound path's holes before adding it to the union.
    for (let i = svg.children.length - 1; i >= 0; i--) {
      const node = svg.children[i];
      const paths = outline(node);
      if (!paths) continue;
      const points = paths.flat();
      if (!points.every(({ X, Y }) => Number.isSafeInteger(X) && Number.isSafeInteger(Y))) continue;
      if (points.every(({ X }) => X < 0) || points.every(({ X }) => X > width) ||
          points.every(({ Y }) => Y < 0) || points.every(({ Y }) => Y > height)) {
        hidden.add(node);
        continue;
      }
      const inFrame = points.every(({ X, Y }) => X >= 0 && X <= width && Y >= 0 && Y <= height);
      const filled = inFrame ? clip(paths, ClipType.ctUnion) : clip(paths, ClipType.ctIntersection, viewport);
      if (!filled) continue;
      const visible = coverage.length ? clip(filled, ClipType.ctDifference, coverage) : filled;
      const opacity = Number(node.attributes.opacity ?? 1);
      const visibleArea = (visible ?? filled).reduce((area, path) => area + Clipper.Area(path), 0);
      if (visible && Math.abs(visibleArea) * opacity < negligibleArea) {
        hidden.add(node);
      } else if (opacity === 1) {
        const inset = insetCoverage(filled);
        if (inset.length) coverage = clip(inset.concat(coverage), ClipType.ctUnion) ?? coverage;
      }
    }
    svg.children = svg.children.filter((node) => !hidden.has(node));
  },
};

export function optimizeSVG(svg) {
  return optimize(svg, {
    plugins: [
      removeOccludedGeometry,
      "removeHiddenElems",
      "removeUnknownsAndDefaults",
      "convertColors",
      { name: "cleanupListOfValues", params: { floatPrecision: 5 } },
      { name: "convertPathData", params: { floatPrecision: 5 } },
    ],
  }).data;
}
