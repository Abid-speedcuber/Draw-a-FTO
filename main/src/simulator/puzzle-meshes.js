import * as THREE from "three";
import { selected } from "./puzzle.js";
import { bodyGeometry } from "./body-geometry.js";
import { parallelBands } from "./parallel-turns.js";
import { insetTriangle, appendTriangleBorder } from "./sticker-surface.js";

// Keep GPU buffers alive across turns. Stickers share a mesh per color and
// physical band; animation changes group transforms, never sticker vertices.
export class PuzzleMeshes {
  constructor(parent, materials, bodyMaterial, { gap = 0.935 } = {}) {
    this.root = new THREE.Group();
    parent.add(this.root);
    this.materials = materials;
    this.bodyMaterial = bodyMaterial;
    this.gap = gap;
    this.pool = [];
    this.groups = [];
    this.bands = [];
    this.bodies = [];
    this.dimMaterials = [];
    this.bodyCache = new Map();
  }
  update(size, state, moves = [], selection = null) {
    const key = JSON.stringify([
      size,
      this.gap,
      moves.map((m) => [m.normal, m.layer, m.depth, m.count]),
    ]);
    const selectionKey = selection
      ? [...selection].sort((a, b) => a - b).join(",")
      : null;
    if (
      this.state === state &&
      this.key === key &&
      this.selectionKey === selectionKey
    )
      return;
    this.state = state;
    this.key = key;
    this.selectionKey = selectionKey;
    this.bands = moves.length
      ? parallelBands(size, moves)
      : [{ move: null, turns: [] }];
    for (const group of this.groups) {
      group.clear();
      group.visible = false;
      group.quaternion.identity();
    }
    for (const mesh of this.pool) mesh.visible = false;
    this.bands.forEach((band, i) => {
      if (!this.groups[i]) {
        this.groups[i] = new THREE.Group();
        this.root.add(this.groups[i]);
      }
      this.groups[i].visible = true;
    });
    let used = 0;
    const write = (positions, material, group) => {
      if (!positions.length) return null;
      let mesh = this.pool[used++];
      if (!mesh) {
        mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
        mesh.frustumCulled = false;
        this.pool.push(mesh);
      }
      let attribute = mesh.geometry.getAttribute("position");
      if (!attribute || attribute.array.length < positions.length) {
        // Dispose only when growing a buffer, so Three also frees the old GPU buffer.
        if (attribute) mesh.geometry.dispose();
        const capacity =
          3 * 2 ** Math.ceil(Math.log2(Math.max(positions.length / 3, 3)));
        attribute = new THREE.BufferAttribute(
          new Float32Array(capacity),
          3,
        ).setUsage(THREE.DynamicDrawUsage);
        mesh.geometry.setAttribute("position", attribute);
      }
      attribute.array.set(positions);
      attribute.needsUpdate = true;
      mesh.geometry.setDrawRange(0, positions.length / 3);
      mesh.material = material;
      mesh.visible = true;
      mesh.quaternion.identity();
      group.add(mesh);
      return mesh;
    };
    const positions = this.bands.map(() =>
      Array.from(
        {
          length: selection ? this.materials.length * 2 : this.materials.length,
        },
        () => [],
      ),
    );
    const border = [];
    const scale = 2 / size,
      gap = this.gap;
    for (const sticker of state) {
      const section =
        this.bands.length === 1
          ? 0
          : this.bands.findIndex((band) => selected(sticker, band.move));
      const color =
          sticker.color +
          (selection && !selection.has(sticker.id) ? this.materials.length : 0),
        out = positions[section][color],
        vertices = sticker.vertices;
      const center = [0, 1, 2].map(
        (axis) =>
          ((vertices[0][axis] + vertices[1][axis] + vertices[2][axis]) *
            scale) /
          3,
      );
      const [a, b, c] = vertices;
      const ab = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const ac = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
      const normal = ab.cross(ac);
      const outward =
        normal.x * center[0] + normal.y * center[1] + normal.z * center[2] > 0;
      const points = (outward ? vertices : [a, c, b]).map((vertex) =>
        vertex.map((value) => value * scale),
      );
      const ink = insetTriangle(points, gap);
      out.push(...ink.flat());
      if (!moves.length && gap < 1) appendTriangleBorder(border, points, ink);
    }
    // The static shell leaves the sticker interiors open. During a turn we
    // still use the solid cut geometry so the newly exposed slices have caps.
    if (!moves.length) {
      const group = this.groups[0];
      const mesh = write(border, this.bodyMaterial, group);
      this.bodies = mesh ? [{ mesh, band: this.bands[0], group }] : [];
    } else {
      this.bodies = this.bands
        .map((band, i) => {
          const cacheKey = JSON.stringify([size, band.move]);
          let body = this.bodyCache.get(cacheKey);
          if (!body) {
            body = bodyGeometry(size, band.move);
            if (this.bodyCache.size >= 128)
              this.bodyCache.delete(this.bodyCache.keys().next().value);
            this.bodyCache.set(cacheKey, body);
          }
          return {
            mesh: write(
              band.move ? body.turning : body.stationary,
              this.bodyMaterial,
              this.groups[i],
            ),
            band,
            group: this.groups[i],
          };
        })
        .filter((b) => b.mesh);
    }
    positions.forEach((colors, section) =>
      colors.forEach((pos, color) => {
        let material = this.materials[color % this.materials.length];
        if (color >= this.materials.length) {
          if (!this.dimMaterials[color - this.materials.length])
            this.dimMaterials[color - this.materials.length] = material.clone();
          material = this.dimMaterials[color - this.materials.length];
          material.color
            .copy(this.materials[color - this.materials.length].color)
            .multiplyScalar(0.24);
        }
        write(pos, material, this.groups[section]);
      }),
    );
  }
  rotate(angles) {
    this.bands.forEach((band, i) => {
      if (band.move)
        this.groups[i].quaternion.setFromAxisAngle(
          new THREE.Vector3(...band.move.normal).normalize(),
          angles(band),
        );
    });
  }
  refreshDimColors() {
    this.dimMaterials.forEach((material, i) =>
      material.color.copy(this.materials[i].color).multiplyScalar(0.24),
    );
  }
  dispose() {
    for (const mesh of this.pool) mesh.geometry.dispose();
    for (const material of this.dimMaterials) material.dispose();
    this.root.removeFromParent();
  }
}
