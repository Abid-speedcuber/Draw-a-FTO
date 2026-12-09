export function insetTriangle(points, ratio) {
  const center = points[0].map(
    (_, axis) => (points[0][axis] + points[1][axis] + points[2][axis]) / 3,
  );
  return points.map((point) =>
    point.map((value, axis) => center[axis] + (value - center[axis]) * ratio),
  );
}

export function appendTriangleBorder(out, outer, inner) {
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    out.push(
      ...outer[i],
      ...outer[j],
      ...inner[j],
      ...outer[i],
      ...inner[j],
      ...inner[i],
    );
  }
}
