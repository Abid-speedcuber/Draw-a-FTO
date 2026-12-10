import assert from "node:assert/strict";
import test from "node:test";
import { optimizeSVG } from "../src/optimize-svg.js";

const svg = (contents) => `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">${contents}</svg>`;
const polygon = (points, fill, opacity = 1) => `<polygon points="${points}" fill="${fill}" opacity="${opacity}"/>`;

test("SVG optimization removes shapes fully covered by opaque faces", () => {
  const result = optimizeSVG(svg(
    polygon("5,5 70,5 5,70", "#ff0000") +
    polygon("110,5 120,5 110,20", "#0000ff") +
    polygon("80,5 85,5 80,20", "#008000") +
    polygon("0,0 44,0 44,90 0,90", "#111111") +
    polygon("40,0 75,0 75,90 40,90", "#222222"),
  ));
  assert.doesNotMatch(result, /red|#f00|blue|#00f/);
  assert.equal(result.match(/<polygon/g)?.length, 3);
  assert.match(result, /viewBox="0 0 100 100"/);
});

test("SVG optimization preserves shapes seen through holes and translucent paint", () => {
  const result = optimizeSVG(svg(
    polygon("3,3 12,3 3,12", "#ff0000") +
    polygon("35,35 45,35 35,45", "#0000ff") +
    polygon("80,5 85,5 80,20", "#008000") +
    '<path d="M0,0L65,0L65,65L0,65ZM25,25L25,55L55,55L55,25Z" fill="#111111"/>' +
    polygon("75,0 95,0 95,25 75,25", "#222222", 0.6),
  ));
  assert.doesNotMatch(result, /red|#f00/);
  assert.equal(result.match(/<polygon/g)?.length, 3);
  assert.match(result, /opacity="0.6"/);
});

test("SVG optimization drops negligible visible area but keeps a visible thin mark", () => {
  const result = optimizeSVG(svg(
    polygon("5,5 5.1,5 5,5.1", "#ff0000") +
    polygon("10,10 30,10 10,10.1", "#0000ff"),
  ));
  assert.doesNotMatch(result, /red|#f00/);
  assert.equal(result.match(/<polygon/g)?.length, 1);
});
