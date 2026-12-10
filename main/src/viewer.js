import * as THREE from "three";
import { FACES } from "./simulator/puzzle.js";
import { PuzzleMeshes } from "./simulator/puzzle-meshes.js";
import { ViewControls } from "./simulator/view-controls.js";
import { InspectionProjection } from "./simulator/inspection-projection.js";
import {
  HOME_POSITION,
  defaultCifRotation,
  DEFAULT_CIF_FRAME,
} from "./simulator/orientation.js";

function setMaterialOpacity(material, opacity) {
  const transparent = opacity < 1;
  if (material.transparent !== transparent) {
    material.transparent = transparent;
    // Three compiles opaque and blended materials into different shaders.
    material.needsUpdate = true;
  }
  material.opacity = opacity;
  material.visible = opacity > 0;
}

export class Viewer {
  constructor(host, onPick, onView) {
    this.host = host;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    this.camera.position.copy(HOME_POSITION);
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.replaceChildren(this.renderer.domElement);
    this.renderer.domElement.setAttribute(
      "aria-label",
      "Interactive FTO. Drag to orbit. Hold a mouse button and scroll to roll.",
    );
    this.renderer.domElement.style.touchAction = "none";
    this.materials = [];
    this.rearMaterials = new Map();
    this.rearMeshes = new Map();
    this.rearRoot = new THREE.Group();
    this.scene.add(this.rearRoot);
    this.bodyMaterial = new THREE.MeshBasicMaterial({
      color: "#080e11",
      side: THREE.FrontSide,
    });
    this.geometry = new PuzzleMeshes(
      this.scene,
      this.materials,
      this.bodyMaterial,
    );
    this.projection = new InspectionProjection(this.scene);
    this.controls = new ViewControls(this.camera, this.renderer.domElement, {
      mode: "legacy",
    });
    this.controls.rotation.copy(defaultCifRotation());
    this.controls.update();
    this.controls.addEventListener("change", () => {
      this.draw();
      onView?.();
    });
    this.controls.addEventListener("tap", (e) => {
      const box = this.renderer.domElement.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(
        new THREE.Vector2(
          ((e.x - box.left) / box.width) * 2 - 1,
          (-(e.y - box.top) / box.height) * 2 + 1,
        ),
        this.camera,
      );
      let hit = null,
        distance = Infinity;
      const projection = this.projection.pick(ray);
      if (projection) {
        hit = this.state.find((sticker) => sticker.id === projection.id);
        if (hit) distance = projection.distance ** 2;
      }
      const p = new THREE.Vector3();
      for (const s of this.state ?? []) {
        const v = s.vertices.map((v) =>
          new THREE.Vector3(...v).multiplyScalar(2 / this.size),
        );
        if (ray.ray.intersectTriangle(...v, false, p)) {
          const d = p.distanceToSquared(ray.ray.origin);
          if (d < distance) {
            distance = d;
            hit = s;
          }
        }
      }
      if (hit) onPick(hit, e);
    });
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
  }
  resetView() {
    this.controls.radius = HOME_POSITION.length();
    this.controls.rotation.copy(defaultCifRotation());
    this.controls.update();
  }
  topView() {
    this.controls.setPosition(
      new THREE.Vector3(...DEFAULT_CIF_FRAME.normals[0])
        .normalize()
        .multiplyScalar(10),
    );
  }
  resize() {
    const { width, height } = this.host.getBoundingClientRect();
    if (!width || !height) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const resolution = Math.min(
      this.settings?.pixels ?? Infinity,
      Math.round(Math.min(width, height) * Math.min(devicePixelRatio, 2)),
    );
    if (
      this.renderer.domElement.width !== resolution ||
      this.renderer.domElement.height !== resolution
    ) {
      this.renderer.setSize(resolution, resolution, false);
    }
    this.draw();
  }
  update(size, state, settings) {
    this.size = size;
    this.state = state;
    this.settings = settings;
    const palette = [...settings.colors];
    const rendered = state.map((s) => {
      let hex = settings.custom ? s.fill : undefined;
      if (settings.mute && !hex) {
        const base =
          palette[s.color] === "transparent" ? "#00000000" : palette[s.color];
        hex =
          "#" +
          new THREE.Color(base.slice(0, 7))
            .lerp(new THREE.Color("#888888"), 0.75)
            .getHexString() +
          base.slice(7);
      }
      if (!hex) return s;
      let index = palette.indexOf(hex);
      if (index < 0) {
        index = palette.length;
        palette.push(hex);
      }
      return { ...s, color: index };
    });
    const border = settings.body;
    this.bodyMaterial.color.set(border.slice(0, 7));
    setMaterialOpacity(
      this.bodyMaterial,
      border.length === 9 ? parseInt(border.slice(7), 16) / 255 : 1,
    );
    palette.forEach((color, i) => {
      this.materials[i] ??= new THREE.MeshBasicMaterial({
        side: THREE.FrontSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const hex = color === "transparent" ? "#00000000" : color;
      this.materials[i].color.set(hex.slice(0, 7));
      setMaterialOpacity(
        this.materials[i],
        hex.length === 9 ? parseInt(hex.slice(7), 16) / 255 : 1,
      );
    });
    // Keep palette lengths in sync; custom sticker inks are extra simulator materials.
    while (this.materials.length > palette.length) {
      const material = this.materials.pop();
      this.rearMaterials.get(material)?.dispose();
      this.rearMaterials.delete(material);
      material.dispose();
    }
    this.palette = palette;
    this.geometry.gap = settings.gap;
    this.geometry.update(size, rendered);
    this.updateRearStickers(
      rendered.some((sticker) => this.materials[sticker.color].opacity < 1),
    );
    this.projection.setVisible(settings.backstickers);
    this.projection.setDistances(settings.outward, settings.backward);
    this.projection.setOpacity(settings.opacity);
    this.projectionState = rendered;
    this.draw();
  }
  updateRearStickers(transparentInk) {
    const showRear = this.bodyMaterial.opacity < 1 || transparentInk;
    this.rearRoot.visible = showRear;
    for (const rear of this.rearMeshes.values()) rear.visible = false;
    for (const mesh of this.geometry.pool) {
      if (!mesh.visible) continue;
      if (mesh.material === this.bodyMaterial) {
        mesh.renderOrder = 0;
        continue;
      }
      mesh.renderOrder = 1;
      if (!showRear) continue;
      let rearMaterial = this.rearMaterials.get(mesh.material);
      if (!rearMaterial) {
        rearMaterial = mesh.material.clone();
        rearMaterial.side = THREE.BackSide;
        this.rearMaterials.set(mesh.material, rearMaterial);
      }
      rearMaterial.color.copy(mesh.material.color);
      setMaterialOpacity(rearMaterial, mesh.material.opacity);
      let rear = this.rearMeshes.get(mesh);
      if (!rear) {
        rear = new THREE.Mesh(mesh.geometry, rearMaterial);
        rear.frustumCulled = false;
        rear.renderOrder = -1;
        this.rearMeshes.set(mesh, rear);
        this.rearRoot.add(rear);
      }
      rear.geometry = mesh.geometry;
      rear.material = rearMaterial;
      rear.visible = true;
    }
  }
  draw() {
    if (!this.settings) return;
    this.camera.zoom = 1 / (1 + this.settings.padding / 100);
    this.camera.fov = this.settings.fov;
    this.camera.updateProjectionMatrix();
    this.projection.render({
      size: this.size,
      state: this.projectionState,
      colors: this.palette,
      camera: this.camera,
      gap: this.settings.backGap ?? this.settings.gap,
      scale: this.settings.backScale ?? 1,
      border: this.settings.backBorder ?? "#080e11",
    });
    this.renderer.render(this.scene, this.camera);
  }
  svg(pixels = this.settings.pixels) {
    this.draw();
    const camera = this.camera.clone();
    camera.zoom = 1;
    camera.aspect = 1;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.scene.updateMatrixWorld(true);
    const triangles = [];
    const borderPaths = [];
    const pad = 1 + this.settings.padding / 100;
    this.scene.traverseVisible((mesh) => {
      if (!mesh.isMesh) return;
      const g = mesh.geometry,
        pos = g.getAttribute("position"),
        colors = g.getAttribute("color"),
        index = g.index;
      if (!pos || !mesh.material.visible) return;
      const material = mesh.material;
      const total = Math.min(
        index ? index.count : pos.count,
        g.drawRange.count,
      );
      for (let i = g.drawRange.start; i + 2 < total; i += 3) {
        const ids = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
        const world = ids.map((id) =>
          new THREE.Vector3()
            .fromBufferAttribute(pos, id)
            .applyMatrix4(mesh.matrixWorld),
        );
        const isBody = material === this.bodyMaterial;
        const isProjection = mesh.parent === this.projection.root;
        let order = 0;
        if (!isProjection) {
          const normal = world[1]
            .clone()
            .sub(world[0])
            .cross(world[2].clone().sub(world[0]));
          const facesCamera =
            normal.dot(camera.position.clone().sub(world[0])) > 0;
          if (
            (!facesCamera && material.side === THREE.FrontSide) ||
            (facesCamera && material.side === THREE.BackSide)
          )
            continue;
          // Painter order mirrors the depth test: far stickers, near border,
          // then near stickers. The detached backsticker projections sit behind.
          order = isBody ? 2 : facesCamera ? 3 : 1;
        }
        const opacity =
          material.opacity * (colors?.itemSize === 4 ? colors.getW(ids[0]) : 1);
        if (!opacity) continue;
        const depth =
          world.reduce(
            (sum, p) =>
              sum + p.clone().applyMatrix4(camera.matrixWorldInverse).z,
            0,
          ) / 3;
        const points = world
          .map((p) => p.project(camera))
          .map(
            (p) =>
              `${(((p.x / pad + 1) * pixels) / 2).toFixed(3)},${(((1 - p.y / pad) * pixels) / 2).toFixed(3)}`,
          )
          .join(" ");
        if (isBody) {
          borderPaths.push("M" + points.replaceAll(" ", "L") + "Z");
          continue;
        }
        const color =
          material.vertexColors && colors
            ? new THREE.Color().fromBufferAttribute(colors, ids[0])
            : material.color;
        triangles.push({
          order,
          depth,
          xml: `<polygon points="${points}" fill="#${color.getHexString()}" opacity="${opacity}"/>`,
        });
      }
    });
    if (borderPaths.length) {
      triangles.push({
        order: 2,
        depth: 0,
        xml: `<path d="${borderPaths.join("")}" fill="#${this.bodyMaterial.color.getHexString()}" opacity="${this.bodyMaterial.opacity}"/>`,
      });
    }
    triangles.sort((a, b) => a.order - b.order || a.depth - b.depth);
    const bg =
      this.settings.background === "transparent"
        ? ""
        : `<rect width="100%" height="100%" fill="${this.settings.background}"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${pixels}" height="${pixels}" viewBox="0 0 ${pixels} ${pixels}">${bg}${triangles.map((t) => t.xml).join("")}</svg>`;
  }
}
