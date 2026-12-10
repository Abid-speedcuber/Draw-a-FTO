(function () {
  "use strict";

  var defaultFaceColors = [
    0xffff00, 0x0000ff, 0xff0000, 0x800080, 0xffffff, 0x00a050, 0x808080,
    0xff8800,
  ];
  var ignoredColor = 8;
  var ignoredColorHex = 0x050505;
  var pieceFacelets = [
    [0, 54, 9, 63],
    [4, 53, 22, 62],
    [8, 67, 35, 49],
    [27, 36, 18, 45],
    [13, 44, 31, 71],
    [26, 40, 17, 58],
    [1, 57],
    [3, 64],
    [6, 51],
    [28, 39],
    [21, 37],
    [15, 42],
    [12, 55],
    [10, 66],
    [33, 69],
    [30, 46],
    [19, 48],
    [24, 60],
  ];
  var polyFaceToFaceletFace = [0, 6, 7, 1, 4, 3, 2, 5];
  var polyStickerToFaceletSlot = [
    [0, 3, 8, 1, 6, 4, 2, 7, 5],
    [0, 1, 4, 2, 5, 7, 3, 6, 8],
    [0, 3, 8, 2, 7, 5, 1, 6, 4],
    [0, 2, 7, 1, 5, 4, 3, 6, 8],
    [4, 6, 8, 7, 5, 2, 3, 1, 0],
    [8, 6, 4, 3, 1, 0, 5, 7, 2],
    [4, 6, 8, 1, 3, 0, 7, 5, 2],
    [8, 3, 0, 6, 1, 4, 5, 7, 2],
  ];
  var ufCenterFacelets = [2, 5, 7, 11, 14, 16, 20, 23, 25, 29, 32, 34];
  var rlCenterFacelets = [38, 41, 43, 47, 50, 52, 65, 68, 70, 56, 59, 61];
  var rlFaceColorToCenterGroup = [0, 1, 3, 2];
  var backStickerFaces = { 2: true, 3: true, 5: true };
  var lastLayerUniqueCenterSlot = [null, 3, 8, 10];
  var targetHighlightHex = 0xf4ff62;
  var swapHighlightHex = 0xff80d4;
  var backLayerFoldAngle = (230 * Math.PI) / 180;
  var ftoKeymap =
    "I:R K:R' D:L E:L' J:U F:U' H:F G:F' S:D L:D' W:B O:B' 8:BR ,:BR' C:BL 3:BL' U:Rw M:Rw' R:Lw' V:Lw Y:[R] N:[R'] T:[L'] B:[L] ;:[U] A:[U'] P:T Q:T'";

  function createFtoViewer(container, options) {
    options = options || {};
    var faceColors = defaultFaceColors.slice();
    faceColors[8] = ignoredColorHex;
    var faceAlphas = [];
    var muted = false;
    var backOpacity = 1;
    var backstickers = false;
    var backSpread = 0;
    var backDepth = 0;
    var projections = [];
    var bottomCap;
    var renderDeferred = false;
    var previewPadding = 0;
    var previewPixels = Infinity;
    var scene;
    var camera;
    var renderer;
    var canvas;
    var projector;
    var cubeObject;
    var cubePieces = [];
    var stickerMeshes = [];
    var faceletToSticker = [];
    var faceletColors = [];
    var puzzle;
    var zoomFactor = 1;
    var orbitPivotY = 0;
    var frameCenterX = 0, frameCenterY = 0;
    var defaultOrbitX = 0.5;
    var defaultOrbitY = -0.0;
    var defaultOrbitZ = 0.01;
    var defaultOrbit = new THREE.Quaternion().multiply(
      new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(1, 0, 0),
        defaultOrbitX,
      ),
      new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        defaultOrbitY,
      ),
    );
    defaultOrbit.multiplySelf(
      new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 0, 1),
        defaultOrbitZ,
      ),
    );
    var orbit = new THREE.Quaternion().copy(defaultOrbit);
    var isDragging = false;
    var didDrag = false;
    var lastX = 0;
    var lastY = 0;
    var activeDragMode = "pan";
    var mode = options.mode || "pan";
    var selectedColor = options.color == null ? 0 : options.color;
    var lastLayerMode = !!options.lastLayerMode;
    var centerTargets = {
      uf: [null, null, null, null],
      rl: [null, null, null, null],
      ufSources: [null, null, null, null],
      rlSources: [null, null, null, null],
      rlTopSources: [[], [], [], []],
    };
    var lastLayerCenterMarks = new Array(12).fill(null);
    var targetPick = null;
    var highlightedFacelets = [];
    var swapSelection = null;
    var pieceSlots = [];
    var pieceKinds = [];
    var faceletToPieceIdx = [];
    var moveQueue = [];
    var animating = false;
    var moveHistory = [];
    var disposed = false;
    var renderedStickerIndexes = {};
    var topFaceOpacity =
      options.topFaceOpacity == null ? 1 : clampOpacity(options.topFaceOpacity);
    var topFaceXOffset =
      options.topFaceXOffset == null
        ? 0
        : clampTopFaceOffset(options.topFaceXOffset);
    var topFaceYOffset =
      options.topFaceYOffset == null
        ? 0
        : clampTopFaceYOffset(options.topFaceYOffset);
    var topFaceZOffset =
      options.topFaceZOffset == null
        ? 0
        : clampTopFaceOffset(options.topFaceZOffset);
    var backLayerFoldEnabled = !!options.backLayerFoldEnabled;
    var sideAngle = 0;
    var sideHinges = [];
    var sideRotations = [];
    var foldedBackOpacity = 1;
    var backXOffset = 0, backYOffset = 0, backZOffset = 0;

    function buildPieceIndex() {
      var inPieces = new Array(72);
      var cornerCount = 6;
      var edgeCount = 12;
      for (var i = 0; i < cornerCount + edgeCount; i++) {
        pieceSlots.push(pieceFacelets[i].slice());
        pieceKinds.push(i < cornerCount ? "corner" : "edge");
        var slots = pieceSlots[pieceSlots.length - 1];
        for (var j = 0; j < slots.length; j++) {
          inPieces[slots[j]] = true;
        }
      }
      for (var f = 0; f < 72; f++) {
        if (inPieces[f]) {
          continue;
        }
        pieceSlots.push([f]);
        pieceKinds.push("center");
      }
      for (var p = 0; p < pieceSlots.length; p++) {
        var pieceSlotList = pieceSlots[p];
        for (var s = 0; s < pieceSlotList.length; s++) {
          faceletToPieceIdx[pieceSlotList[s]] = p;
        }
      }
    }
    buildPieceIndex();

    function initPuzzle() {
      puzzle = poly3d.makePuzzle(8, [-5, 1 / 3, -1 / 3], [], [-5]);
      puzzle.parser = poly3d.makePuzzleParser(puzzle);
      renderedStickerIndexes = stickerIndexesTouchedByMove("U");

      scene = new THREE.Scene();
      scene.sortProjectedFaces = sortShell;
      cubeObject = new THREE.Object3D();
      scene.addObject(cubeObject);
      sideHinges = findSideHinges();

      var uTurn = puzzle.twistyDetails[puzzle.getTwistyIdx("1U")];
      var cutPlane = puzzle.twistyPlanes[uTurn[2]];
      var rim = new Map();
      var topY = cutPlane.dis;
      puzzle.enumFacesPolys(function (face, p, poly, idx) {
        if (poly.area < 0.001) {
          return;
        }
        var borderPoly = poly.trim(-0.004) || poly;
        var borderCords = borderPoly.projection(puzzle.faceUVs[face]);
        var cords = scaledPoints(borderCords, 0.935);
        var logicalFace = polyFaceToFaceletFace[face];
        var faceletIndex = logicalFace * 9 + polyStickerToFaceletSlot[face][p];
        var borderMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
        var borderMesh = new THREE.Mesh(new THREE.Ploy(borderCords, cords), [
          borderMat,
        ]);
        var ownMat = new THREE.MeshBasicMaterial({
          color: faceColors[logicalFace],
        });
        var mesh = new THREE.Mesh(new THREE.Ploy(cords), [ownMat]);
        var hingeY = hingeYFromPoints(borderCords);
        borderMesh.doubleSided = true;
        borderMesh.ftoOutlineGroup = logicalFace;
        borderMesh.ftoStickerInk = ownMat;
        borderMesh.overdraw = false;
        mesh.doubleSided = true;
        mesh.ftoInkLayer = true;
        mesh.overdraw = false;
        mesh.ftoStickerIndex = idx;
        mesh.ftoFaceletIndex = faceletIndex;
        borderMesh.ftoOriginalPoints = borderCords;
        borderMesh.ftoStickerIndex = idx;
        borderMesh.ftoFaceletIndex = faceletIndex;

        var sticker = new THREE.Object3D();
        sticker.addChild(borderMesh);
        sticker.addChild(mesh);
        var m = twistyjs
          .axify(
            puzzle.faceUVs[face][0],
            puzzle.faceUVs[face][1],
            puzzle.facePlanes[face].norm,
          )
          .multiplySelf(new THREE.Matrix4().setTranslation(0, 0, 1));
        sticker.matrix.copy(m);
        sticker.matrixAutoUpdate = false;
        sticker.update();

        cubePieces[idx] = [
          m,
          sticker,
          logicalFace,
          faceletIndex,
          mesh,
          borderMat,
          borderMesh,
          hingeY,
        ];
        faceletToSticker[faceletIndex] = idx;
        faceletColors[faceletIndex] = logicalFace;
        applyStickerOpacity(idx);
        applyStickerVisualTransform(idx);
        if (renderedStickerIndexes[idx]) {
          for (var edge of poly.paths) {
            var point = edge.p1;
            topY = Math.max(topY, point.y);
            if (Math.abs(cutPlane.side(point)) > 1e-7) continue;
            var key = [point.x, point.z]
              .map(function (n) {
                return Math.round(n * 1e7);
              })
              .join(",");
            rim.set(key, [point.x, point.z]);
          }
          stickerMeshes.push(mesh);
          stickerMeshes.push(borderMesh);
          cubeObject.addChild(sticker);

          var projection = new THREE.Object3D();
          projection.matrixAutoUpdate = false;
          var projectedBorder = new THREE.Mesh(
            new THREE.Ploy(borderCords, cords),
            [new THREE.MeshBasicMaterial({ color: 0x080e11 })],
          );
          var projectedInk = new THREE.Mesh(new THREE.Ploy(cords), [
            new THREE.MeshBasicMaterial({ color: faceColors[logicalFace] }),
          ]);
          projectedBorder.doubleSided = projectedInk.doubleSided = true;
          projectedBorder.ftoStickerInk = projectedInk.materials[0];
          projectedInk.ftoInkLayer = true;
          projectedBorder.ftoSurface = projectedInk.ftoSurface = "projection";
          projectedBorder.ftoStickerIndex = projectedInk.ftoStickerIndex = idx;
          projectedBorder.ftoOriginalPoints = borderCords;
          projection.addChild(projectedBorder);
          projection.addChild(projectedInk);
          cubeObject.addChild(projection);
          projections.push({
            piece: cubePieces[idx],
            node: projection,
            border: projectedBorder,
            ink: projectedInk,
          });
        }
      });

      // The U slice's open rim is horizontal in the diagram's local coordinates.
      // Join its actual cut vertices so the cap meets the perimeter stickers.
      var perimeter = convexRim([...rim.values()]);
      bottomCap = new THREE.Mesh(new THREE.Ploy(perimeter), [
        new THREE.MeshBasicMaterial({ color: 0x080e11 }),
      ]);
      bottomCap.geometry.ftoContourLengths = [perimeter.length];
      bottomCap.rotation.x = Math.PI / 2;
      bottomCap.position.y = cutPlane.dis;
      bottomCap.doubleSided = true;
      bottomCap.ftoSurface = "cap";
      bottomCap.visible = false;
      cubeObject.addChild(bottomCap);

      cubeObject.scale = new THREE.Vector3(0.62, 0.62, 0.62);
      orbitPivotY = (cutPlane.dis + topY) / 2;
      updateOrbit();
    }

    function convexRim(points) {
      var sorted = points.sort(function (a, b) {
        return a[0] - b[0] || a[1] - b[1];
      });
      function half(path) {
        var hull = [];
        for (var point of path) {
          while (hull.length >= 2) {
            var a = hull[hull.length - 2],
              b = hull[hull.length - 1];
            var turn =
              (b[0] - a[0]) * (point[1] - a[1]) -
              (b[1] - a[1]) * (point[0] - a[0]);
            if (turn > 1e-7) break;
            hull.pop();
          }
          hull.push(point);
        }
        hull.pop();
        return hull;
      }
      return half(sorted).concat(half(sorted.slice().reverse()));
    }

    function sortShell(a, b) {
      var splitShell =
        sideAngle || backLayerFoldEnabled || animating || topFaceXOffset || topFaceYOffset || topFaceZOffset;
      var order = b.z - a.z || a.ftoInkLayer - b.ftoInkLayer;
      if (splitShell && !bottomCap.visible) return order;
      function layer(face) {
        if (face.ftoSurface === "projection") return 0;
        if (face.ftoSurface === "cap") return splitShell ? 2 : 3;
        var towardEye = camera.position.clone().subSelf(face.centroidWorld);
        var side = face.normalWorld.dot(towardEye) > 0 ? 3 : 1;
        return splitShell ? side : side + face.ftoInkLayer;
      }
      // Keep the cap and near borders together so their shared edges are
      // filled in one pass before the near stickers are painted.
      return layer(a) - layer(b) ||
        Number(b.ftoSurface === "cap") - Number(a.ftoSurface === "cap") || order;
    }

    function stickerIndexesTouchedByMove(move) {
      var rendered = {};
      var parsed = puzzle.parser.parseScramble(move);
      if (parsed.length !== 1) {
        return rendered;
      }
      var idx = puzzle.getTwistyIdx(parsed[0][0]);
      if (idx == -1) {
        return rendered;
      }
      puzzle.enumFacesPolys(function (face, p, poly, stickerIndex) {
        for (var k = 2; k < puzzle.twistyDetails[idx].length; k++) {
          if (
            puzzle.twistyPlanes[puzzle.twistyDetails[idx][k]].side(
              poly.center,
            ) < 0
          ) {
            return;
          }
        }
        rendered[stickerIndex] = true;
      });
      return rendered;
    }

    function clampOpacity(value) {
      return Math.max(0, Math.min(1, Number(value)));
    }

    function clampTopFaceOffset(value) {
      return Math.max(-1600, Math.min(1600, Number(value)));
    }

    function clampTopFaceYOffset(value) {
      return clampTopFaceOffset(value);
    }

    function hingeYFromPoints(points) {
      var maxY = -Infinity;
      for (var i = 0; i < points.length; i++) {
        maxY = Math.max(maxY, points[i][1]);
      }
      return maxY;
    }

    function topFaceOffsetForFacelet(faceletIndex) {
      if (Math.floor(faceletIndex / 9) !== 0) {
        return { x: 0, y: 0, z: 0 };
      }
      return {
        x: topFaceXOffset * 0.01,
        y: topFaceYOffset * 0.01,
        z: topFaceZOffset * 0.01,
      };
    }

    function applyCommonAxisTranslation(matrix, offset) {
      matrix.multiply(
        new THREE.Matrix4().setTranslation(offset.x, offset.y, offset.z),
        matrix,
      );
    }

    function findSideHinges() {
      var top = puzzle.facePlanes[0];
      var up = new THREE.Vector3(top.norm.x, top.norm.y, top.norm.z);
      var hinges = [];
      puzzle.facePlanes.forEach(function (plane, face) {
        var normal = new THREE.Vector3(plane.norm.x, plane.norm.y, plane.norm.z);
        var slope = normal.dot(up);
        // Only these three faces share a full edge with the top face.
        if (slope <= 0 || slope >= 1 - 1e-7) return;
        var outward = normal.subSelf(up.clone().multiplyScalar(slope));
        var distance = (plane.dis - slope * top.dis) / outward.length();
        outward.normalize();
        hinges[polyFaceToFaceletFace[face]] = {
          pivot: up.clone().multiplyScalar(top.dis).addSelf(outward.clone().multiplyScalar(distance)),
          axis: outward.crossSelf(up),
        };
      });
      return hinges;
    }

    function sideRotation(hinge, angle) {
      var turn = new THREE.Matrix4().setRotationAxis(hinge.axis, angle);
      // Rotate about the shared edge by keeping its pivot in place.
      turn.setPosition(hinge.pivot.clone().subSelf(turn.multiplyVector3(hinge.pivot.clone())));
      return turn;
    }

    function isFoldedBackFace(faceletIndex) {
      return backLayerFoldEnabled && backStickerFaces[Math.floor(faceletIndex / 9)];
    }

    function applyStickerVisualTransform(stickerIndex) {
      var sticker = cubePieces[stickerIndex];
      if (!sticker) {
        return;
      }
      var matrix = sticker[1].matrix.copy(sticker[0]);
      var face = Math.floor(sticker[3] / 9);
      var opening = sideRotations[face];
      var foldedBackFace = isFoldedBackFace(sticker[3]);
      if (foldedBackFace && face === 5) {
        var hinge = sticker[7];
        // Doodling folds the physical B stickers around their top edges.
        matrix.multiplySelf(new THREE.Matrix4().setTranslation(0, hinge, 0));
        matrix.multiplySelf(new THREE.Matrix4().setRotationX(backLayerFoldAngle));
        matrix.multiplySelf(new THREE.Matrix4().setTranslation(0, -hinge, 0));
      }
      if (opening) matrix.multiply(opening, matrix);
      if (foldedBackFace) {
        applyCommonAxisTranslation(matrix, {
          x: backXOffset * 0.01,
          y: backYOffset * 0.01,
          z: backZOffset * 0.01,
        });
      }
      var offset = topFaceOffsetForFacelet(sticker[3]);
      if (offset.x || offset.y || offset.z) {
        matrix.multiplySelf(
          new THREE.Matrix4().setTranslation(offset.x, offset.y, offset.z),
        );
      }
      sticker[1].update();
    }

    function updateCameraDistance() {
      if (!camera) {
        return;
      }
      var offsetMagnitude = backLayerFoldEnabled
        ? Math.hypot(
            topFaceXOffset, topFaceYOffset, topFaceZOffset,
            backXOffset, backYOffset, backZOffset,
          )
        : Math.hypot(topFaceXOffset, topFaceYOffset, topFaceZOffset);
      camera.position.z = (4.2 + offsetMagnitude * 0.022) * zoomFactor;
    }

    function refreshAllStickerVisualTransforms() {
      for (var i = 0; i < cubePieces.length; i++) {
        if (cubePieces[i]) {
          applyStickerVisualTransform(i);
        }
      }
      updateCameraDistance();
      render();
    }

    function topFaceOpacityForFacelet(faceletIndex) {
      return Math.floor(faceletIndex / 9) === 0 ? topFaceOpacity : 1;
    }

    function applyStickerOpacity(stickerIndex) {
      var sticker = cubePieces[stickerIndex];
      if (!sticker) {
        return;
      }
      var opacity = isFoldedBackFace(sticker[3])
        ? foldedBackOpacity
        : topFaceOpacityForFacelet(sticker[3]);
      var colorMaterial = sticker[4].materials[0];
      var borderMaterial = sticker[5];
      colorMaterial.opacity =
        opacity * (faceAlphas[sticker[2]] == null ? 1 : faceAlphas[sticker[2]]);
      colorMaterial.transparent = colorMaterial.opacity < 1;
      borderMaterial.opacity = opacity * (borderMaterial.inkAlpha ?? 1);
      borderMaterial.transparent = borderMaterial.opacity < 1;
    }

    function refreshAllStickerOpacity() {
      for (var i = 0; i < cubePieces.length; i++) {
        if (cubePieces[i]) {
          applyStickerOpacity(i);
        }
      }
      render();
    }

    function stickerColorHex(color, faceletIndex) {
      if (color === ignoredColor) {
        return ignoredColorHex;
      }
      if (lastLayerMode && isLastLayerCenterColor(color)) {
        var info = centerInfo(faceletIndex);
        if (info && info.orbit === "rl") {
          return lastLayerCenterMarks[info.slot] === "fixed"
            ? lastLayerVariantColor(color, "fixed")
            : lastLayerCenterMarks[info.slot] === "top"
              ? lastLayerVariantColor(color, "top")
              : faceColors[color];
        }
      }
      var value = faceColors[color];
      if (muted && color < 8 && value != null)
        return mixHex(value, 0x888888, 0.75);
      return value;
    }

    function applyFaceColors(colors, refresh) {
      if (!colors || colors.length < 8) {
        return;
      }
      for (var i = 0; i < Math.min(colors.length, faceColors.length); i++) {
        var value = colors[i];
        if (typeof value === "string") {
          var text = value.replace("#", "");
          faceAlphas[i] =
            text.length === 8 ? parseInt(text.slice(6), 16) / 255 : 1;
          value = parseInt(text.slice(0, 6), 16);
        }
        if (Number.isFinite(value)) {
          faceColors[i] = value;
        }
      }
      if (refresh) {
        refreshAllStickerDisplays();
      }
    }

    function isLastLayerCenterColor(color) {
      return color >= 5 && color <= 7;
    }

    function lastLayerVariantColor(color, role) {
      return mixHex(
        faceColors[color],
        role === "fixed" ? 0x000000 : 0xffffff,
        role === "fixed" ? 0.22 : 0.32,
      );
    }

    function mixHex(base, target, amount) {
      var br = (base >> 16) & 255;
      var bg = (base >> 8) & 255;
      var bb = base & 255;
      var tr = (target >> 16) & 255;
      var tg = (target >> 8) & 255;
      var tb = target & 255;
      var r = Math.round(br + (tr - br) * amount);
      var g = Math.round(bg + (tg - bg) * amount);
      var b = Math.round(bb + (tb - bb) * amount);
      return (r << 16) | (g << 8) | b;
    }

    function setStickerDisplayColor(stickerIndex, color) {
      var sticker = cubePieces[stickerIndex];
      if (!sticker) {
        return;
      }
      var material = sticker[4].materials[0];
      material.color.setHex(color);
      applyStickerOpacity(stickerIndex);
    }

    function refreshStickerDisplayByFacelet(faceletIndex) {
      var stickerIndex = faceletToSticker[faceletIndex];
      if (stickerIndex != null) {
        setStickerDisplayColor(
          stickerIndex,
          stickerColorHex(faceletColors[faceletIndex], faceletIndex),
        );
      }
    }

    function refreshAllStickerDisplays() {
      for (var i = 0; i < cubePieces.length; i++) {
        if (cubePieces[i]) {
          refreshStickerDisplayByFacelet(cubePieces[i][3]);
        }
      }
      render();
    }

    function clearTargetHighlights() {
      for (var i = 0; i < highlightedFacelets.length; i++) {
        refreshStickerDisplayByFacelet(highlightedFacelets[i]);
      }
      highlightedFacelets = [];
    }

    function showTargetHighlights(facelets) {
      clearTargetHighlights();
      highlightedFacelets = facelets.slice();
      for (var i = 0; i < highlightedFacelets.length; i++) {
        var stickerIndex = faceletToSticker[highlightedFacelets[i]];
        if (stickerIndex != null) {
          setStickerDisplayColor(stickerIndex, targetHighlightHex);
        }
      }
    }

    function setStickerColor(stickerIndex, color) {
      var sticker = cubePieces[stickerIndex];
      if (!sticker) {
        return;
      }
      var info = centerInfo(sticker[3]);
      if (info && info.orbit === "rl") {
        lastLayerCenterMarks[info.slot] = null;
        removeTopSource(info.slot);
        for (
          var colorGroup = 0;
          colorGroup < centerTargets.rlSources.length;
          colorGroup++
        ) {
          if (centerTargets.rlSources[colorGroup] === info.slot) {
            centerTargets.rl[colorGroup] = null;
            centerTargets.rlSources[colorGroup] = null;
          }
        }
      }
      setStickerDisplayColor(stickerIndex, stickerColorHex(color, sticker[3]));
      sticker[2] = color;
      faceletColors[sticker[3]] = color;
      applyStickerOpacity(stickerIndex);
    }

    function setLastLayerCenterColor(stickerIndex, color, role) {
      var sticker = cubePieces[stickerIndex];
      if (!sticker) {
        return;
      }
      setStickerColor(stickerIndex, color);
      var info = centerInfo(sticker[3]);
      if (
        lastLayerMode &&
        info &&
        info.orbit === "rl" &&
        isLastLayerCenterColor(color)
      ) {
        lastLayerCenterMarks[info.slot] = role;
        refreshStickerDisplayByFacelet(sticker[3]);
      }
    }

    function notifyState() {
      if (options.onFacelets) {
        options.onFacelets(getFacelets());
      }
    }

    function getCenterTargets() {
      return {
        uf: centerTargets.uf.slice(),
        rl: centerTargets.rl.slice(),
        ufSources: centerTargets.ufSources.slice(),
        rlSources: centerTargets.rlSources.slice(),
        rlTopSources: centerTargets.rlTopSources.map(function (sources) {
          return sources.slice();
        }),
      };
    }

    function notifyCenterTargets() {
      if (options.onCenterTargets) {
        options.onCenterTargets(getCenterTargets());
      }
    }

    function applyMoveInstant(moveName) {
      var idx = puzzle.getTwistyIdx(moveName.axis);
      if (idx == -1) {
        return false;
      }
      var maxPow = puzzle.twistyDetails[idx][1];
      var pow = ((moveName.pow % maxPow) + maxPow) % maxPow;
      var perm = puzzle.moveTable[idx];
      var nextState = [];
      for (var i = 0; i < perm.length; i++) {
        var val = i;
        for (var j = 0; j < pow; j++) {
          val = perm[val] < 0 ? val : perm[val];
        }
        var sticker = cubePieces[val];
        if (!sticker) {
          continue;
        }
        nextState[i] = sticker[2];
      }
      for (var k = 0; k < perm.length; k++) {
        if (!cubePieces[k] || nextState[k] === undefined) {
          continue;
        }
        setStickerColor(k, nextState[k]);
        applyStickerVisualTransform(k);
      }
      notifyState();
      return true;
    }

    function animateMove(moveName, cb) {
      var idx = puzzle.getTwistyIdx(moveName.axis);
      if (idx == -1) {
        if (cb) cb();
        return;
      }
      var plane = puzzle.twistyPlanes[puzzle.twistyDetails[idx][2]];
      var fullAngle =
        (Math.PI * 2 * moveName.pow) / puzzle.twistyDetails[idx][1];
      var speedup = Math.min(3, 1 + moveQueue.length);
      var steps = Math.max(1, Math.round(4 / speedup));
      var step = 0;
      var affected = [];
      puzzle.enumFacesPolys(function (face, p, poly, i) {
        for (var k = 2; k < puzzle.twistyDetails[idx].length; k++) {
          if (
            puzzle.twistyPlanes[puzzle.twistyDetails[idx][k]].side(
              poly.center,
            ) < 0
          ) {
            return;
          }
        }
        affected.push(i);
      });
      function tick() {
        if (disposed) {
          return;
        }
        step++;
        var rot = new THREE.Matrix4().setRotationAxis(
          plane.norm,
          -fullAngle / steps,
        );
        for (var k = 0; k < affected.length; k++) {
          var sticker = cubePieces[affected[k]];
          if (!sticker) {
            continue;
          }
          sticker[1].matrix.multiply(rot, sticker[1].matrix);
          sticker[1].update();
        }
        render();
        if (step < steps) {
          requestAnimationFrame(tick);
        } else {
          applyMoveInstant(moveName);
          if (cb) cb();
        }
      }
      requestAnimationFrame(tick);
    }

    function processQueue() {
      if (animating || moveQueue.length === 0) {
        return;
      }
      animating = true;
      var mv = moveQueue.shift();
      animateMove(mv, function () {
        animating = false;
        processQueue();
      });
    }

    function moveName2str(axis, pow) {
      var m = /^(\d+)([A-Za-z]+)$/.exec(axis);
      if (!m) {
        return "";
      }
      var face = m[2];
      var maxPow = 3;
      var idx = puzzle.getTwistyIdx(axis);
      if (idx != -1) {
        maxPow = puzzle.twistyDetails[idx][1];
      }
      pow = ((pow % maxPow) + maxPow) % maxPow;
      if (pow === 0) {
        return "";
      }
      var suffix = pow === 1 ? "" : pow === maxPow - 1 ? "'" : pow;
      return face + suffix;
    }

    function queueMove(axis, pow) {
      moveQueue.push({ axis: axis, pow: pow });
      moveHistory.push(moveName2str(axis, pow));
      if (options.onMove) {
        options.onMove(moveHistory.slice());
      }
      processQueue();
    }

    function parseMove(move) {
      var parsed = puzzle.parser.parseScramble(move);
      return parsed.length === 1 ? parsed[0] : null;
    }

    function applyAlgorithm(algorithm) {
      var parsed = parseAlgorithm(algorithm);
      for (var i = 0; i < parsed.length; i++) {
        queueMove(parsed[i][0], parsed[i][1]);
      }
    }

    function applyAlgorithmInstant(algorithm) {
      clearCenterTargetPick();
      clearLastLayerCenterMarks();
      clearSwapSelection();
      var parsed = parseAlgorithm(algorithm);
      for (var i = 0; i < parsed.length; i++) {
        applyMoveInstant({ axis: parsed[i][0], pow: parsed[i][1] });
      }
      if (lastLayerMode) {
        applyLastLayerMarksBySlot();
      }
      render();
    }

    function getFacelets() {
      return faceletColors.slice();
    }

    // Pure color-state helpers for the combination search. The FTO is rendered
    // as a fixed set of 72 facelet slots whose colors are permuted by moves, so
    // each move is fully described by a 72-entry transition table:
    //   next[j] = state[transition[j]]
    function identityFacelets() {
      var t = new Array(72);
      for (var fi = 0; fi < 72; fi++) {
        t[fi] = fi;
      }
      return t;
    }

    function faceletTransitionForMove(axis, pow) {
      var idx = puzzle.getTwistyIdx(axis);
      if (idx == -1) {
        return null;
      }
      var perm = puzzle.moveTable[idx];
      var maxPow = puzzle.twistyDetails[idx][1];
      var p = ((pow % maxPow) + maxPow) % maxPow;
      var t = new Array(72);
      for (var i = 0; i < perm.length; i++) {
        var val = i;
        for (var j = 0; j < p; j++) {
          val = perm[val] < 0 ? val : perm[val];
        }
        var sticker = cubePieces[i];
        var source = cubePieces[val];
        if (sticker && source) {
          t[sticker[3]] = source[3];
        }
      }
      for (var fi = 0; fi < 72; fi++) {
        if (t[fi] == null) {
          t[fi] = fi;
        }
      }
      return t;
    }

    function getFaceletTransition(algorithm) {
      var parsed = parseAlgorithm(algorithm);
      if (parsed.length === 0) {
        return null;
      }
      var t = identityFacelets();
      for (var i = 0; i < parsed.length; i++) {
        var move = faceletTransitionForMove(parsed[i][0], parsed[i][1]);
        if (move == null) {
          return null;
        }
        var next = new Array(72);
        for (var fi = 0; fi < 72; fi++) {
          next[fi] = t[move[fi]];
        }
        t = next;
      }
      return t;
    }

    function setSwapStickerColor(stickerIndex, color) {
      var sticker = cubePieces[stickerIndex];
      if (!sticker) {
        return;
      }
      setStickerDisplayColor(stickerIndex, stickerColorHex(color, sticker[3]));
      sticker[2] = color;
      faceletColors[sticker[3]] = color;
      applyStickerOpacity(stickerIndex);
    }

    function setStickerBorderColor(stickerIndex, hex) {
      var sticker = cubePieces[stickerIndex];
      if (!sticker || !sticker[5]) {
        return;
      }
      sticker[5].color.setHex(hex);
    }

    function applyPieceOutline(pieceIdx) {
      var slots = pieceSlots[pieceIdx];
      for (var i = 0; i < slots.length; i++) {
        var stickerIndex = faceletToSticker[slots[i]];
        if (stickerIndex != null) {
          setStickerBorderColor(stickerIndex, swapHighlightHex);
        }
      }
    }

    function clearPieceOutline(pieceIdx) {
      var slots = pieceSlots[pieceIdx];
      for (var i = 0; i < slots.length; i++) {
        var stickerIndex = faceletToSticker[slots[i]];
        if (stickerIndex != null) {
          setStickerBorderColor(stickerIndex, 0x000000);
        }
      }
    }

    function setSwapSelection(pieceIdx) {
      clearSwapSelection();
      swapSelection = pieceIdx;
      applyPieceOutline(pieceIdx);
      render();
    }

    function clearSwapSelection() {
      if (swapSelection == null) {
        return;
      }
      var old = swapSelection;
      swapSelection = null;
      clearPieceOutline(old);
    }

    function swapPieces(a, b) {
      var fa = pieceSlots[a];
      var fb = pieceSlots[b];
      var colorsA = [];
      var colorsB = [];
      var marksA = [];
      var marksB = [];
      for (var i = 0; i < fa.length; i++) {
        colorsA.push(faceletColors[fa[i]]);
        colorsB.push(faceletColors[fb[i]]);
        marksA.push(lastLayerMarkForFacelet(fa[i]));
        marksB.push(lastLayerMarkForFacelet(fb[i]));
      }
      for (var i = 0; i < fa.length; i++) {
        setSwapStickerColor(faceletToSticker[fa[i]], colorsB[i]);
        setSwapStickerColor(faceletToSticker[fb[i]], colorsA[i]);
        setLastLayerMarkForFacelet(fa[i], marksB[i]);
        setLastLayerMarkForFacelet(fb[i], marksA[i]);
      }
      rebuildLastLayerTargetsFromMarks();
    }

    function flipCornerParity(pieceIdx) {
      var slots = pieceSlots[pieceIdx];
      var colors = [];
      for (var i = 0; i < slots.length; i++) {
        colors.push(faceletColors[slots[i]]);
      }
      for (var i = 0; i < slots.length; i++) {
        setSwapStickerColor(
          faceletToSticker[slots[i]],
          colors[(i + 2) % slots.length],
        );
      }
    }

    function swapAt(x, y) {
      var stickerIndex = pickSticker(x, y);
      if (stickerIndex == null || !cubePieces[stickerIndex]) {
        clearSwapSelection();
        render();
        return;
      }
      var faceletIndex = cubePieces[stickerIndex][3];
      var pieceIdx = faceletToPieceIdx[faceletIndex];
      if (pieceIdx == null) {
        return;
      }

      if (swapSelection === pieceIdx) {
        if (pieceKinds[pieceIdx] === "corner") {
          flipCornerParity(pieceIdx);
          clearSwapSelection();
          render();
          notifyState();
        } else {
          clearSwapSelection();
          render();
        }
        return;
      }

      if (swapSelection == null) {
        setSwapSelection(pieceIdx);
        return;
      }

      if (pieceKinds[swapSelection] === pieceKinds[pieceIdx]) {
        var selected = swapSelection;
        swapPieces(selected, pieceIdx);
        clearSwapSelection();
        render();
        notifyState();
        return;
      }

      setSwapSelection(pieceIdx);
    }

    function centerInfo(faceletIndex) {
      var ufSlot = ufCenterFacelets.indexOf(faceletIndex);
      if (ufSlot !== -1) {
        return { orbit: "uf", slot: ufSlot, color: Math.floor(ufSlot / 3) };
      }
      var rlSlot = rlCenterFacelets.indexOf(faceletIndex);
      if (rlSlot !== -1) {
        return { orbit: "rl", slot: rlSlot, color: Math.floor(rlSlot / 3) };
      }
      return null;
    }

    function lastLayerMarkForFacelet(faceletIndex) {
      var info = centerInfo(faceletIndex);
      return info && info.orbit === "rl"
        ? lastLayerCenterMarks[info.slot]
        : null;
    }

    function setLastLayerMarkForFacelet(faceletIndex, mark) {
      var info = centerInfo(faceletIndex);
      if (info && info.orbit === "rl") {
        lastLayerCenterMarks[info.slot] = mark;
        refreshStickerDisplayByFacelet(faceletIndex);
      }
    }

    function selectedCenterGroup() {
      return selectedCenterGroupForColor(selectedColor);
    }

    function selectedCenterGroupForColor(color) {
      if (color < 4) {
        return { orbit: "uf", color: color };
      }
      return {
        orbit: "rl",
        color: rlFaceColorToCenterGroup[color - 4],
      };
    }

    function targetCandidatesForSelection() {
      var group = selectedCenterGroup();
      var facelets = group.orbit === "uf" ? ufCenterFacelets : rlCenterFacelets;
      var candidates = [];
      for (var slot = 0; slot < facelets.length; slot++) {
        if (Math.floor(slot / 3) === group.color) {
          candidates.push(facelets[slot]);
        }
      }
      return {
        orbit: group.orbit,
        color: group.color,
        sourceSlot: null,
        candidates: candidates,
      };
    }

    function beginCenterTargetPick(faceletIndex) {
      var info = centerInfo(faceletIndex);
      var group = selectedCenterGroup();
      if (!info || info.orbit !== group.orbit) {
        return false;
      }
      targetPick = targetCandidatesForSelection();
      targetPick.sourceSlot = info.slot;
      showTargetHighlights(targetPick.candidates);
      render();
      return true;
    }

    function chooseCenterTarget(faceletIndex) {
      if (!targetPick) {
        return false;
      }
      var info = centerInfo(faceletIndex);
      if (
        !info ||
        info.orbit !== targetPick.orbit ||
        info.color !== targetPick.color
      ) {
        clearCenterTargetPick();
        return true;
      }
      centerTargets[targetPick.orbit][targetPick.color] = info.slot;
      centerTargets[targetPick.orbit + "Sources"][targetPick.color] =
        targetPick.sourceSlot;
      clearCenterTargetPick();
      notifyCenterTargets();
      render();
      return true;
    }

    function markLastLayerUniqueCenter(faceletIndex) {
      if (!lastLayerMode || selectedColor < 5 || selectedColor > 7) {
        return false;
      }
      var info = centerInfo(faceletIndex);
      var group = selectedCenterGroup();
      if (!info || !group || info.orbit !== "rl") {
        return false;
      }
      clearLastLayerFixedCenter(group.color);
      setLastLayerCenterColor(
        faceletToSticker[faceletIndex],
        selectedColor,
        "fixed",
      );
      centerTargets.rl[group.color] = lastLayerUniqueCenterSlot[group.color];
      centerTargets.rlSources[group.color] = info.slot;
      removeTopSource(info.slot);
      clearCenterTargetPick();
      notifyState();
      notifyCenterTargets();
      render();
      return true;
    }

    function clearLastLayerFixedCenter(colorGroup) {
      var oldSource = centerTargets.rlSources[colorGroup];
      if (oldSource != null) {
        lastLayerCenterMarks[oldSource] = "top";
        addTopSource(colorGroup, oldSource);
        refreshStickerDisplayByFacelet(rlCenterFacelets[oldSource]);
      }
      centerTargets.rl[colorGroup] = null;
      centerTargets.rlSources[colorGroup] = null;
    }

    function addTopSource(colorGroup, sourceSlot) {
      removeTopSource(sourceSlot);
      if (centerTargets.rlTopSources[colorGroup].indexOf(sourceSlot) === -1) {
        centerTargets.rlTopSources[colorGroup].push(sourceSlot);
      }
    }

    function removeTopSource(sourceSlot) {
      for (var color = 0; color < centerTargets.rlTopSources.length; color++) {
        var sources = centerTargets.rlTopSources[color];
        var index = sources.indexOf(sourceSlot);
        if (index !== -1) {
          sources.splice(index, 1);
        }
      }
    }

    function rebuildLastLayerTargetsFromMarks() {
      for (var color = 1; color <= 3; color++) {
        centerTargets.rl[color] = null;
        centerTargets.rlSources[color] = null;
        centerTargets.rlTopSources[color] = [];
      }
      if (!lastLayerMode) {
        notifyCenterTargets();
        return;
      }
      for (var slot = 0; slot < rlCenterFacelets.length; slot++) {
        var mark = lastLayerCenterMarks[slot];
        if (!mark) {
          continue;
        }
        var color = selectedCenterGroupForColor(
          faceletColors[rlCenterFacelets[slot]],
        ).color;
        if (color < 1 || color > 3) {
          continue;
        }
        if (mark === "fixed") {
          centerTargets.rl[color] = lastLayerUniqueCenterSlot[color];
          centerTargets.rlSources[color] = slot;
        } else if (
          mark === "top" &&
          centerTargets.rlTopSources[color].indexOf(slot) === -1
        ) {
          centerTargets.rlTopSources[color].push(slot);
        }
      }
      notifyCenterTargets();
    }

    function clearLastLayerCenterMarks() {
      for (var i = 0; i < lastLayerCenterMarks.length; i++) {
        lastLayerCenterMarks[i] = null;
      }
      for (var color = 1; color <= 3; color++) {
        centerTargets.rl[color] = null;
        centerTargets.rlSources[color] = null;
      }
      centerTargets.rlTopSources = [[], [], [], []];
      for (var slot = 0; slot < rlCenterFacelets.length; slot++) {
        refreshStickerDisplayByFacelet(rlCenterFacelets[slot]);
      }
      notifyCenterTargets();
    }

    function applyLastLayerResetMarks() {
      var fixedSlotByColor = [null, 3, 8, 10];
      var faceletColorByGroup = [4, 5, 7, 6];
      for (var color = 1; color <= 3; color++) {
        var fixedSlot = fixedSlotByColor[color];
        var paintColor = faceletColorByGroup[color];
        setLastLayerCenterColor(
          faceletToSticker[rlCenterFacelets[fixedSlot]],
          paintColor,
          "fixed",
        );
        centerTargets.rl[color] = fixedSlot;
        centerTargets.rlSources[color] = fixedSlot;
        for (var slot = 0; slot < rlCenterFacelets.length; slot++) {
          if (Math.floor(slot / 3) !== color || slot === fixedSlot) {
            continue;
          }
          setLastLayerCenterColor(
            faceletToSticker[rlCenterFacelets[slot]],
            paintColor,
            "top",
          );
          centerTargets.rlTopSources[color].push(slot);
        }
      }
    }

    function applyLastLayerMarksBySlot() {
      var fixedSlotByColor = [null, 3, 8, 10];
      lastLayerCenterMarks = new Array(12).fill(null);
      centerTargets.rlTopSources = [[], [], [], []];
      for (var color = 1; color <= 3; color++) {
        var fixedSlot = fixedSlotByColor[color];
        lastLayerCenterMarks[fixedSlot] = "fixed";
        centerTargets.rl[color] = fixedSlot;
        centerTargets.rlSources[color] = fixedSlot;
        for (var slot = 0; slot < rlCenterFacelets.length; slot++) {
          if (Math.floor(slot / 3) !== color || slot === fixedSlot) {
            continue;
          }
          lastLayerCenterMarks[slot] = "top";
          centerTargets.rlTopSources[color].push(slot);
        }
      }
      for (var i = 0; i < rlCenterFacelets.length; i++) {
        refreshStickerDisplayByFacelet(rlCenterFacelets[i]);
      }
      notifyCenterTargets();
    }

    function setFacelets(colors) {
      if (!colors || colors.length !== 72) {
        return;
      }
      clearCenterTargetPick();
      clearSwapSelection();
      for (var f = 0; f < 72; f++) {
        var stickerIndex = faceletToSticker[f];
        if (stickerIndex == null || colors[f] == null) {
          continue;
        }
        setStickerColor(stickerIndex, colors[f]);
      }
      if (lastLayerMode) {
        applyLastLayerMarksBySlot();
      }
      render();
      notifyState();
      notifyCenterTargets();
    }

    function canMarkLastLayerCenter(faceletIndex) {
      var info = centerInfo(faceletIndex);
      return (
        lastLayerMode &&
        selectedColor >= 5 &&
        selectedColor <= 7 &&
        info &&
        info.orbit === "rl"
      );
    }

    function clearCenterTargetPick() {
      targetPick = null;
      clearTargetHighlights();
    }

    function parseAlgorithm(algorithm) {
      algorithm = algorithm || "";
      if (options.resolveAlgorithm)
        algorithm = options.resolveAlgorithm(algorithm);
      var expanded = algorithm
        .replace(/’/g, "'")
        .replace(/[()]/g, " ")
        .replace(
          /\b([MESN])(['’2i]?)(?![A-Za-z0-9])/g,
          function (_, slice, suffix) {
            var face =
              slice === "M"
                ? "R"
                : slice === "E"
                  ? "U"
                  : slice === "N"
                    ? "L"
                    : "F";
            var inverse =
              (slice !== "S" && slice !== "N") !== suffix.length > 0;
            return (
              face.toLowerCase() +
              (inverse ? "'" : "") +
              " " +
              face +
              (inverse ? "" : "'")
            );
          },
        )
        .replace(
          /\b(BR|BL|[UDFRLB])s(['’2i]?)(?![A-Za-z0-9])/g,
          function (_, face, suffix) {
            return (
              face.toLowerCase() +
              (suffix ? "'" : "") +
              " " +
              face +
              (suffix ? "" : "'")
            );
          },
        )
        .replace(
          /\b(br|bl|[udfrlb])(['’2i]?)(?![A-Za-z0-9])/g,
          function (_, face, suffix) {
            return (
              "2" +
              face[0].toUpperCase() +
              face.slice(1) +
              (suffix === "i" || suffix === "’" ? "'" : suffix)
            );
          },
        )
        .replace(/\b(BR|BL|[UDFRLB])w/g, function (_, face) {
          return "2" + face[0] + face.slice(1).toLowerCase();
        })
        .replace(/\b(BR|BL|[UDFRLB])i(?=\s|$)/g, "$1'")
        .replace(/\bBR\b/g, "Br")
        .replace(/\bBL\b/g, "Bl");
      return puzzle.parser.parseScramble(expanded);
    }

    function setupCamera() {
      camera = new THREE.Camera(30, 1, 0.1, 1000);
      camera.target = { position: new THREE.Vector3(0, 0, 0) };
      camera.position = new THREE.Vector3(0, 0, 4.2);
      updateCameraDistance();
    }

    function updateOrbit() {
      if (!cubeObject) {
        return;
      }
      cubeObject.quaternion.copy(orbit);
      cubeObject.useQuaternion = true;
      // The last layer sits above the octahedron's origin. Keep the pivot
      // inside the slice so the diagram rotates in place.
      cubeObject.position.set(0, -orbitPivotY * cubeObject.scale.y, 0);
      orbit.multiplyVector3(cubeObject.position);
      cubeObject.updateMatrix();
    }

    function setupMouseControls(canvasEl) {
      var cleanup = [];
      function onCleanup(fn) {
        cleanup.push(fn);
      }
      function setCursor(cursor) {
        canvasEl.style.cursor = cursor;
        container.style.cursor = cursor;
      }
      function endDrag() {
        if (!isDragging) {
          return;
        }
        isDragging = false;
        didDrag = false;
        setCursor(mode === "pan" ? "grab" : "crosshair");
      }
      function pointerDown(x, y) {
        var picked = pickSticker(x, y);
        activeDragMode = mode === "paint" && picked != null ? "paint" : "pan";
        isDragging = true;
        didDrag = false;
        lastX = x;
        lastY = y;
        setCursor(activeDragMode === "pan" ? "grabbing" : "crosshair");
      }
      function pointerMove(x, y) {
        if (!isDragging) {
          return;
        }
        var dx = x - lastX;
        var dy = y - lastY;
        if (Math.abs(dx) + Math.abs(dy) > 2) {
          didDrag = true;
        }
        lastX = x;
        lastY = y;
        if (activeDragMode !== "pan") {
          return;
        }
        var len = Math.sqrt(dx * dx + dy * dy);
        if (len < 0.01) {
          return;
        }
        var axis = new THREE.Vector3(dy / len, dx / len, 0);
        var delta = new THREE.Quaternion().setFromAxisAngle(axis, len * 0.008);
        orbit.copy(new THREE.Quaternion().multiply(delta, orbit)).normalize();
        updateOrbit();
        render(false);
      }
      function rotateZ(amount) {
        var delta = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 0, 1),
          amount,
        );
        orbit.copy(new THREE.Quaternion().multiply(delta, orbit)).normalize();
        updateOrbit();
        render(false);
      }
      function pointerUp(x, y, shiftKey, ctrlKey) {
        if (!isDragging) {
          return;
        }
        if (!didDrag && x != null && y != null) {
          if (activeDragMode === "paint") {
            paintAt(x, y, shiftKey, ctrlKey);
          } else if (mode === "swap") {
            swapAt(x, y);
          }
        }
        endDrag();
      }

      var onMouseDown = function (e) {
        if (e.button !== 0) {
          return;
        }
        e.preventDefault();
        pointerDown(e.clientX, e.clientY);
      };
      var onMouseMove = function (e) {
        if (e.buttons === 0) {
          endDrag();
          return;
        }
        pointerMove(e.clientX, e.clientY);
      };
      var onMouseUp = function (e) {
        if (e.button !== 0) {
          return;
        }
        pointerUp(e.clientX, e.clientY, e.shiftKey, e.ctrlKey);
      };
      var onContextMenu = function (e) {
        e.preventDefault();
        endDrag();
        ignorePieceAt(e.clientX, e.clientY);
      };
      var onWheel = function (e) {
        if (!isDragging || activeDragMode !== "pan") {
          return;
        }
        e.preventDefault();
        rotateZ((-Math.sign(e.deltaY) * Math.PI) / 90);
      };
      var onBlur = function () {
        endDrag();
      };
      var onTouchStart = function (e) {
        if (e.touches.length !== 1) {
          return;
        }
        pointerDown(e.touches[0].clientX, e.touches[0].clientY);
      };
      var onTouchMove = function (e) {
        if (e.touches.length !== 1) {
          return;
        }
        pointerMove(e.touches[0].clientX, e.touches[0].clientY);
      };
      var onTouchEnd = function (e) {
        if (e.touches.length > 0) {
          return;
        }
        var touch = e.changedTouches[0];
        pointerUp(touch && touch.clientX, touch && touch.clientY, false, false);
      };

      container.addEventListener("mousedown", onMouseDown);
      onCleanup(function () {
        container.removeEventListener("mousedown", onMouseDown);
      });
      container.addEventListener("contextmenu", onContextMenu);
      onCleanup(function () {
        container.removeEventListener("contextmenu", onContextMenu);
      });
      window.addEventListener("mousemove", onMouseMove);
      onCleanup(function () {
        window.removeEventListener("mousemove", onMouseMove);
      });
      window.addEventListener("mouseup", onMouseUp);
      onCleanup(function () {
        window.removeEventListener("mouseup", onMouseUp);
      });
      window.addEventListener("blur", onBlur);
      onCleanup(function () {
        window.removeEventListener("blur", onBlur);
      });
      container.addEventListener("wheel", onWheel, { passive: false });
      onCleanup(function () {
        container.removeEventListener("wheel", onWheel);
      });
      container.addEventListener("touchstart", onTouchStart, { passive: true });
      container.addEventListener("touchmove", onTouchMove, { passive: true });
      container.addEventListener("touchend", onTouchEnd);
      onCleanup(function () {
        container.removeEventListener("touchstart", onTouchStart);
        container.removeEventListener("touchmove", onTouchMove);
        container.removeEventListener("touchend", onTouchEnd);
      });

      return cleanup;
    }

    function paintAt(x, y, shiftKey, ctrlKey) {
      var stickerIndex = pickSticker(x, y);
      if (stickerIndex == null) {
        if (targetPick) {
          clearCenterTargetPick();
          render();
        }
        return;
      }
      if (options.onPaint) {
        var action = options.onPaint(
          stickerIndex,
          cubePieces[stickerIndex][2],
          cubePieces[stickerIndex][3],
        );
        if (action === false) return;
        if (typeof action === "string") {
          if (action === "unfill")
            setStickerColor(
              stickerIndex,
              Math.floor(cubePieces[stickerIndex][3] / 9),
            );
          else {
            var inkAlpha =
              action.length === 9 ? parseInt(action.slice(7), 16) / 255 : 1;
            var ink = parseInt(action.replace("#", "").slice(0, 6), 16);
            var ci = faceColors.indexOf(ink, 9);
            if (ci < 0 || faceAlphas[ci] !== inkAlpha) {
              ci = Math.max(9, faceColors.length);
              faceColors[ci] = ink;
              faceAlphas[ci] = inkAlpha;
            }
            setStickerColor(stickerIndex, ci);
            applyStickerOpacity(stickerIndex);
          }
          render();
          notifyState();
          return;
        }
      }
      var faceletIndex = cubePieces[stickerIndex][3];
      if (chooseCenterTarget(faceletIndex)) {
        return;
      }
      if (ctrlKey && markLastLayerUniqueCenter(faceletIndex)) {
        return;
      }
      if (canMarkLastLayerCenter(faceletIndex)) {
        var info = centerInfo(faceletIndex);
        var group = selectedCenterGroup();
        if (
          info &&
          group &&
          centerTargets.rlSources[group.color] === info.slot
        ) {
          clearLastLayerFixedCenter(group.color);
        }
        setLastLayerCenterColor(stickerIndex, selectedColor, "top");
        addTopSource(group.color, info.slot);
        notifyCenterTargets();
      } else {
        setStickerColor(stickerIndex, selectedColor);
      }
      if (shiftKey) {
        beginCenterTargetPick(faceletIndex);
      }
      render();
      notifyState();
    }

    function ignorePieceAt(x, y) {
      var stickerIndex = pickSticker(x, y);
      if (stickerIndex == null || !cubePieces[stickerIndex]) {
        return;
      }
      clearCenterTargetPick();
      var faceletIndex = cubePieces[stickerIndex][3];
      var group = pieceFacelets.find(function (facelets) {
        return facelets.indexOf(faceletIndex) !== -1;
      });
      if (!group) {
        group = [faceletIndex];
      }
      for (var i = 0; i < group.length; i++) {
        var groupedSticker = faceletToSticker[group[i]];
        if (groupedSticker != null) {
          setStickerColor(groupedSticker, ignoredColor);
        }
      }
      render();
      notifyState();
    }

    function pickSticker(x, y) {
      if (!canvas || !projector) {
        return null;
      }
      var rect = canvas.getBoundingClientRect();
      var vector = new THREE.Vector3(
        ((x - rect.left) / rect.width) * 2 - 1,
        -((y - rect.top) / rect.height) * 2 + 1,
        0.5,
      );
      projector.unprojectVector(vector, camera);
      var direction = vector.subSelf(camera.position).normalize();
      var ray = new THREE.Ray(camera.position, direction);
      var hits = ray.intersectObjects(stickerMeshes);
      if (!hits.length && backstickers && !backLayerFoldEnabled) {
        if (bottomCap.visible && bottomCap.materials[0].opacity === 1 && ray.intersectObject(bottomCap).length)
          return null;
        var visibleProjections = projections
          .filter(function (copy) { return copy.ink.visible; })
          .flatMap(function (copy) { return [copy.ink, copy.border]; });
        hits = ray.intersectObjects(visibleProjections);
      }
      return hits.length ? hits[0].object.ftoStickerIndex : null;
    }

    function bindKeyboard() {
      var actions = {};
      var pairs = ftoKeymap.split(" ");
      var char2code = { 59: 186, 61: 187 };
      pairs.forEach(function (pair) {
        var parts = pair.split(":");
        if (parts.length !== 2) {
          return;
        }
        var key = parts[0];
        var moveStr = parts[1];
        var keyCode =
          key.length === 1
            ? key.toUpperCase().charCodeAt(0)
            : char2code[key] || 0;
        if (key === ";") {
          keyCode = 186;
        }
        var parsed = parseMove(moveStr);
        if (parsed) {
          actions[keyCode] = parsed;
        }
      });
      var onKeyDown = function (e) {
        if (
          isTypingTarget(e.target) ||
          isTypingTarget(document.activeElement)
        ) {
          return;
        }
        if (e.altKey || e.ctrlKey || e.metaKey) {
          return;
        }
        var action = actions[e.keyCode];
        if (action) {
          queueMove(action[0], action[1]);
          e.preventDefault();
        }
      };
      document.addEventListener("keydown", onKeyDown);
      return function () {
        document.removeEventListener("keydown", onKeyDown);
      };
    }

    function isTypingTarget(target) {
      if (!target) {
        return false;
      }
      var tag = target.tagName ? target.tagName.toLowerCase() : "";
      return (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target.isContentEditable
      );
    }

    function updateBackProjections() {
      // Measure the eye in puzzle coordinates so the projection follows the orbit.
      var eye = camera.position.clone();
      THREE.Matrix4.makeInvert(cubeObject.matrix).multiplyVector3(eye);
      var radius = eye.length();
      var away = eye.clone().normalize().multiplyScalar(-backDepth);
      for (var copy of projections) {
        var source = copy.piece[0];
        var opening = sideRotations[Math.floor(copy.piece[3] / 9)];
        if (opening) source = new THREE.Matrix4().multiply(opening, source);
        var normal = new THREE.Vector3(source.n13, source.n23, source.n33);
        var plane = normal.dot(eye);
        var faceDistance = normal.dot(source.getPosition());
        var visible =
          backstickers &&
          !backLayerFoldEnabled &&
          backOpacity > 0 &&
          plane < faceDistance - 1e-8 &&
          plane < faceDistance + backSpread - (backDepth * plane) / radius;
        copy.border.visible = copy.ink.visible = visible;
        if (!visible) continue;
        copy.node.matrix.copy(source);
        var displacement = normal.multiplyScalar(backSpread).addSelf(away);
        applyCommonAxisTranslation(copy.node.matrix, displacement);
        copy.node.matrixWorldNeedsUpdate = true;
        var material = copy.ink.materials[0];
        var sourceMaterial = copy.piece[4].materials[0];
        material.color.setHex(sourceMaterial.color.hex);
        material.opacity = backOpacity * sourceMaterial.opacity;
        copy.border.materials[0].opacity =
          backOpacity * (copy.border.materials[0].inkAlpha ?? 1);
      }
    }

    function scaledPoints(points, ratio) {
      var center = [0, 0];
      for (var point of points) {
        center[0] += point[0] / points.length;
        center[1] += point[1] / points.length;
      }
      return points.map(function (point) {
        return [
          center[0] + (point[0] - center[0]) * ratio,
          center[1] + (point[1] - center[1]) * ratio,
        ];
      });
    }

    function resizeSticker(ink, border, ratio, scale) {
      var points = border.ftoOriginalPoints;
      var outer = scaledPoints(points, scale);
      var fullSize = ratio === 1;
      var inner = fullSize ? outer : scaledPoints(points, ratio * scale);
      ink.geometry = new THREE.Ploy(inner);
      // At 1 the sticker is the entire polygon and there is no border to draw.
      border.geometry = fullSize ? new THREE.Geometry() : new THREE.Ploy(outer, inner);
      ink.geometry.computeBoundingSphere();
      border.geometry.computeBoundingSphere();
    }

    function frameProjection(padding, recenter) {
      updateBackProjections();
      camera.updateProjectionMatrix();
      var matrix = camera.projectionMatrix;
      if (recenter) measureFrame(matrix);
      // Keep the framing fixed during orbit. The bounds change as corners
      // rotate and as different rear faces become visible.
      var zoom = 1 / (1 + padding / 100);
      matrix.n11 *= zoom;
      matrix.n22 *= zoom;
      matrix.n13 = frameCenterX * zoom;
      matrix.n23 = frameCenterY * zoom;
    }

    function measureFrame(matrix) {
      // Measure with a wide frustum so geometry beyond the export frame still
      // contributes to centering.
      var horizontal = matrix.n11;
      var vertical = matrix.n22;
      var measureScale = 0.125;
      matrix.n11 = horizontal * measureScale;
      matrix.n22 = vertical * measureScale;
      var elements = projector.projectScene(scene, camera, false);
      var left = Infinity,
        right = -Infinity,
        bottom = Infinity,
        top = -Infinity;
      for (var element of elements) {
        if (
          (!element.v3 && !element.ftoContours) ||
          !element.meshMaterials.some(function (mat) {
            return mat.opacity > 0;
          })
        )
          continue;
        var points = element.ftoContours
          ? element.ftoContours.flat()
          : [element.v1, element.v2, element.v3, element.v4]
              .filter(Boolean)
              .map(function (vertex) {
                return vertex.positionScreen;
              });
        for (var point of points) {
          left = Math.min(left, point.x);
          right = Math.max(right, point.x);
          bottom = Math.min(bottom, point.y);
          top = Math.max(top, point.y);
        }
      }
      matrix.n11 = horizontal;
      matrix.n22 = vertical;
      frameCenterX = Number.isFinite(left) ? (left + right) / (2 * measureScale) : 0;
      frameCenterY = Number.isFinite(bottom) ? (bottom + top) / (2 * measureScale) : 0;
    }

    function render(recenter = true) {
      if (renderDeferred) return;
      frameProjection(previewPadding, recenter);
      renderer.render(scene, camera);
    }

    function resize() {
      if (!canvas || !canvas.parentElement) {
        return;
      }
      var rect = canvas.parentElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var size = Math.min(
        previewPixels,
        Math.round(
          Math.min(rect.width, rect.height) * Math.min(devicePixelRatio, 2),
        ),
      );
      if (canvas.width !== size || canvas.height !== size)
        renderer.setSize(size, size);
      render(false);
    }

    function copyPngToClipboard() {
      if (
        !canvas ||
        !navigator.clipboard ||
        !navigator.clipboard.write ||
        typeof ClipboardItem === "undefined"
      ) {
        return Promise.reject(
          new Error("PNG clipboard copy is not available in this browser."),
        );
      }
      var dataUrl = canvas.toDataURL("image/png");
      var parts = dataUrl.split(",");
      var mime = (parts[0].match(/:(.*?);/) || [])[1] || "image/png";
      var binary = atob(parts[1]);
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      var blob = new Blob([bytes], { type: mime });
      return navigator.clipboard.write([
        new ClipboardItem({ "image/png": blob }),
      ]);
    }

    applyFaceColors(options.faceColors, false);
    initPuzzle();
    setupCamera();
    renderer = new THREE.CanvasRenderer();
    projector = new THREE.Projector();
    canvas = renderer.domElement;
    if (!options.externalControls)
      canvas.style.cursor = mode === "pan" ? "grab" : "crosshair";
    canvas.style.touchAction = "none";
    canvas.style.userSelect = "none";
    canvas.draggable = false;
    container.innerHTML = "";
    if (!options.externalControls)
      container.style.cursor = mode === "pan" ? "grab" : "crosshair";
    container.style.touchAction = "none";
    container.style.userSelect = "none";
    container.appendChild(canvas);
    var mouseCleanup = options.externalControls
      ? []
      : setupMouseControls(canvas);
    var unbindKeyboard = function () {};
    function setKeyboardEnabled(enabled) {
      unbindKeyboard();
      unbindKeyboard = enabled ? bindKeyboard() : function () {};
    }
    setKeyboardEnabled(options.keyboard !== false);
    var resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    resize();
    notifyState();
    notifyCenterTargets();

    return {
      applyAlgorithm: applyAlgorithm,
      applyAlgorithmInstant: applyAlgorithmInstant,
      queueMove: queueMove,
      getFacelets: getFacelets,
      setFacelets: setFacelets,
      setKeyboardEnabled: setKeyboardEnabled,
      getFaceletTransition: getFaceletTransition,
      getCenterTargets: getCenterTargets,
      copyPngToClipboard: copyPngToClipboard,
      getSlotCenters: function () {
        return cubePieces.filter(Boolean).map(function (s) {
          var vertices = s[4].geometry.vertices;
          var p = new THREE.Vector3();
          for (var j = 0; j < vertices.length; j++)
            p.addSelf(vertices[j].position);
          p.multiplyScalar(1 / vertices.length);
          s[0].multiplyVector3(p);
          return { facelet: s[3], point: [p.x, p.y, p.z] };
        });
      },
      batch: function (update) {
        renderDeferred = true;
        try {
          update();
        } finally {
          renderDeferred = false;
        }
        render();
      },
      setStickerRatios: function (frontRatio, backRatio, backScale) {
        var cache = [frontRatio, backRatio, backScale, backLayerFoldEnabled].join(",");
        if (this.ratioCache === cache) return;
        this.ratioCache = cache;
        for (var piece of cubePieces) {
          if (!piece) continue;
          var folded = isFoldedBackFace(piece[3]);
          var scale = folded ? backScale : 1;
          var ratio = folded ? backRatio : frontRatio;
          resizeSticker(piece[4], piece[6], ratio, scale);
        }
        for (var copy of projections) {
          resizeSticker(copy.ink, copy.border, backRatio, backScale);
        }
        render();
      },
      setBackOpacity: function (value) {
        backOpacity = value;
        render();
      },
      setFoldedBackOpacity: function (value) {
        foldedBackOpacity = clampOpacity(value);
        refreshAllStickerOpacity();
      },
      setBackstickers: function (enabled, spread, depth) {
        backstickers = enabled;
        backSpread = spread;
        backDepth = depth;
        render();
      },
      setSolidBottom: function (enabled) {
        bottomCap.visible = enabled;
        render(false);
      },
      setBorder: function (color, backColor) {
        function setInk(material, ink) {
          material.color.setHex(parseInt(ink.slice(1, 7), 16));
          material.inkAlpha =
            ink.length === 9 ? parseInt(ink.slice(7), 16) / 255 : 1;
        }
        for (var i = 0; i < cubePieces.length; i++) {
          if (!cubePieces[i]) continue;
          var piece = cubePieces[i];
          setInk(piece[5], isFoldedBackFace(piece[3]) ? backColor : color);
          applyStickerOpacity(i);
        }
        var bottomMaterial = bottomCap.materials[0];
        setInk(bottomMaterial, color);
        bottomMaterial.opacity = bottomMaterial.inkAlpha;
        for (var copy of projections)
          setInk(copy.border.materials[0], backColor);
        render();
      },
      setMuted: function (value) {
        muted = !!value;
        refreshAllStickerDisplays();
      },
      resetPaint: function () {
        for (var i = 0; i < cubePieces.length; i++)
          if (cubePieces[i] && cubePieces[i][2] >= 9)
            setStickerColor(i, Math.floor(cubePieces[i][3] / 9));
        render();
        notifyState();
      },
      setPalette: function (colors) {
        faceColors = colors.map(function (c, i) {
          if (typeof c === "number") return c;
          var text = c.replace("#", "");
          faceAlphas[i] =
            text.length === 8 ? parseInt(text.slice(6), 16) / 255 : 1;
          return parseInt(text.slice(0, 6), 16);
        });
      },
      getPalette: function () {
        return faceColors.map(function (color, i) {
          return (
            "#" +
            ("000000" + color.toString(16)).slice(-6) +
            (
              "00" +
              Math.round(
                (faceAlphas[i] == null ? 1 : faceAlphas[i]) * 255,
              ).toString(16)
            ).slice(-2)
          );
        });
      },
      paintTap: function (x, y, shift, ctrl) {
        if (mode === "paint") paintAt(x, y, shift, ctrl);
      },
      setZoom: function (value) {
        zoomFactor = value;
        updateCameraDistance();
        render(false);
      },
      getView: function () {
        return [orbit.x, orbit.y, orbit.z, orbit.w];
      },
      setView: function (q, zoom = zoomFactor) {
        orbit.set(q[0], q[1], q[2], q[3]);
        zoomFactor = zoom;
        updateCameraDistance();
        updateOrbit();
        render(false);
      },
      setPreviewPixels: function (pixels) {
        previewPixels = pixels;
        resize();
      },
      setPadding: function (padding) {
        previewPadding = padding;
        render();
      },
      exportSVG: function (size, padding, background) {
        frameProjection(padding, false);
        var elements = projector.projectScene(scene, camera, true, 2 / size);
        var polygons = [];
        var scale = size / 2;
        for (var i = 0; i < elements.length; i++) {
          var e = elements[i];
          if (e.ftoContours) {
            var outlineMaterial = e.meshMaterials[0];
            if (!outlineMaterial.opacity) continue;
            var path = e.ftoContours
              .map(function (loop) {
                return (
                  "M" +
                  loop
                    .map(function (point) {
                      return (
                        size / 2 +
                        point.x * scale +
                        "," +
                        (size / 2 - point.y * scale)
                      );
                    })
                    .join("L") +
                  "Z"
                );
              })
              .join("");
            polygons.push(
              '<path d="' +
                path +
                '" fill="#' +
                ("000000" + outlineMaterial.color.hex.toString(16)).slice(-6) +
                '" opacity="' +
                outlineMaterial.opacity +
                '"/>',
            );
            continue;
          }
          if (!e.v1 || !e.v3) continue;
          var vertices = [e.v1, e.v2, e.v3];
          if (e.v4) vertices.push(e.v4);
          var mats = e.meshMaterials || [];
          if (mats[0] instanceof THREE.MeshFaceMaterial) mats = e.faceMaterials;
          for (var j = 0; j < mats.length; j++) {
            var mat = mats[j];
            if (!mat || !mat.color || !mat.opacity) continue;
            var points = vertices
              .map(function (v) {
                return (
                  size / 2 +
                  v.positionScreen.x * scale +
                  "," +
                  (size / 2 - v.positionScreen.y * scale)
                );
              })
              .join(" ");
            polygons.push(
              '<polygon points="' +
                points +
                '" fill="#' +
                ("000000" + mat.color.hex.toString(16)).slice(-6) +
                '" opacity="' +
                mat.opacity +
                '"/>',
            );
          }
        }
        render(false);
        return (
          '<svg xmlns="http://www.w3.org/2000/svg" width="' +
          size +
          '" height="' +
          size +
          '" viewBox="0 0 ' +
          size +
          " " +
          size +
          '">' +
          (background === "transparent"
            ? ""
            : '<rect width="100%" height="100%" fill="' + background + '"/>') +
          polygons.join("") +
          "</svg>"
        );
      },
      setMode: function (nextMode) {
        mode = nextMode;
        if (mode === "swap") {
          clearCenterTargetPick();
        } else {
          clearSwapSelection();
        }
        if (canvas && !options.externalControls) {
          canvas.style.cursor = mode === "pan" ? "grab" : "crosshair";
          container.style.cursor = mode === "pan" ? "grab" : "crosshair";
        }
        render();
      },
      setColor: function (color) {
        selectedColor = color;
      },
      setFaceColors: function (colors) {
        applyFaceColors(colors, true);
      },
      setTopFaceOpacity: function (opacity) {
        topFaceOpacity = clampOpacity(opacity);
        refreshAllStickerOpacity();
      },
      setSideAngle: function (angle) {
        angle = Math.max(0, Math.min(70.5, Number(angle) || 0));
        if (angle === sideAngle) return;
        sideAngle = angle;
        sideRotations = angle
          ? sideHinges.map(function (hinge) { return sideRotation(hinge, angle * Math.PI / 180); })
          : [];
        refreshAllStickerVisualTransforms();
      },
      setTopFaceXOffset: function (offset) {
        topFaceXOffset = clampTopFaceOffset(offset);
        refreshAllStickerVisualTransforms();
      },
      setTopFaceYOffset: function (offset) {
        topFaceYOffset = clampTopFaceYOffset(offset);
        refreshAllStickerVisualTransforms();
      },
      setTopFaceZOffset: function (offset) {
        topFaceZOffset = clampTopFaceOffset(offset);
        refreshAllStickerVisualTransforms();
      },
      setBackLayerFoldEnabled: function (enabled, x = 0, y = 0, z = 0) {
        backLayerFoldEnabled = !!enabled;
        backXOffset = x;
        backYOffset = y;
        backZOffset = z;
        refreshAllStickerVisualTransforms();
      },
      setLastLayerMode: function (enabled) {
        lastLayerMode = !!enabled;
        clearCenterTargetPick();
        if (!lastLayerMode) {
          clearLastLayerCenterMarks();
        }
        for (var i = 0; i < cubePieces.length; i++) {
          if (cubePieces[i]) {
            refreshStickerDisplayByFacelet(cubePieces[i][3]);
          }
        }
        render();
      },
      resetPuzzle: function () {
        clearCenterTargetPick();
        clearSwapSelection();
        moveQueue = [];
        animating = false;
        moveHistory = [];
        centerTargets = {
          uf: [null, null, null, null],
          rl: [null, null, null, null],
          ufSources: [null, null, null, null],
          rlSources: [null, null, null, null],
          rlTopSources: [[], [], [], []],
        };
        lastLayerCenterMarks = new Array(12).fill(null);
        for (var i = 0; i < cubePieces.length; i++) {
          if (cubePieces[i]) {
            setStickerColor(i, Math.floor(cubePieces[i][3] / 9));
            applyStickerVisualTransform(i);
          }
        }
        if (lastLayerMode) {
          applyLastLayerResetMarks();
        }
        if (options.onMove) {
          options.onMove([]);
        }
        render();
        notifyState();
        notifyCenterTargets();
      },
      resetView: function () {
        orbit.copy(defaultOrbit);
        zoomFactor = 1;
        updateCameraDistance();
        updateOrbit();
        render();
      },
      dispose: function () {
        disposed = true;
        isDragging = false;
        didDrag = false;
        for (var i = 0; i < mouseCleanup.length; i++) {
          mouseCleanup[i]();
        }
        unbindKeyboard();
        resizeObserver.disconnect();
        if (canvas && canvas.parentElement) {
          canvas.parentElement.removeChild(canvas);
        }
      },
    };
  }

  window.createFtoViewer = createFtoViewer;
})();
