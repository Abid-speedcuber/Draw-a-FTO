import * as THREE from "three";
import { Viewer } from "./viewer.js";
import { createStateBridge } from "./state-bridge.js";
import { ViewControls } from "./simulator/view-controls.js";
import { FACES, solvedState } from "./simulator/puzzle.js";
import { DEFAULT_CIF_FRAME } from "./simulator/orientation.js";
import { execute, parseAlgorithm } from "./algorithm.ts";
import { resolveInputAlgorithm, invertInputAlgorithm } from "./rotation.ts";
const $ = (id) => document.getElementById(id);
const defaults = {
  size: 3,
  design: "default",
  pixels: 600,
  padding: 0,
  gap: 0.935,
  fov: 36,
  backstickers: false,
  outward: 1,
  backward: 0.65,
  opacity: 0.6,
  backGap: 0.935,
  backScale: 1,
  backBorder: "#080e11",
  background: "transparent",
  colors: FACES.map((f) => f.color),
  mute: false,
  format: "png",
  topOpacity: 1,
  topX: 0,
  topY: 0,
  topZ: 0,
  sideAngle: 0,
  fold: false,
  foldOpacity: 1,
  backX: 0,
  backY: 0,
  backZ: 0,
  solidBottom: false,
  body: "#080e11",
  rotationX: 0,
  rotationY: 0,
  rotationZ: 0,
  rotationMode: "relative",
};
let settings = structuredClone(defaults),
  input = "",
  mode = "setup",
  custom = false,
  tool = "orbit",
  fill = "#ff4040",
  recents = [],
  state = solvedState(3),
  undo = [],
  redo = [],
  ll = null,
  llUpdating = false;
try {
  const saved = JSON.parse(localStorage.getItem("draw-a-fto-v1"));
  if (saved) {
    settings = { ...settings, ...saved.settings };
    input = saved.input ?? "";
    mode = saved.mode ?? "setup";
  }
} catch {}
let initialSaved;
try {
  initialSaved = JSON.parse(localStorage.getItem("draw-a-fto-v1"));
} catch {}
const params = new URLSearchParams(location.search);
try {
  if (params.has("state")) {
    const s = JSON.parse(params.get("state"));
    settings = { ...settings, ...s.settings };
    input = s.input ?? "";
    mode = s.mode ?? "setup";
  }
} catch {}
if (!Number.isInteger(settings.size) || settings.size < 1 || settings.size > 6)
  settings.size = 3;
if (settings.design === "ll") settings.size = 3;
state = solvedState(settings.size);
const range = (id, label, min, max, step = 1) =>
  `<div class="field"><label class="field-label" for="${id}-input">${label}</label><div class="slider-combo"><input id="${id}-slider" type="range" min="${min}" max="${max}" step="${step}" value="${settings[id]}"><input id="${id}-input" type="number" min="${min}" max="${max}" step="${step}" value="${settings[id]}"></div></div>`;
const toggle = (id, label) =>
  `<div class="toggle-row"><span class="toggle-label">${label}</span><label class="toggle-switch"><input type="checkbox" id="${id}" aria-label="${label}" ${settings[id] ? "checked" : ""}><span class="toggle-track"></span></label></div>`;
$("sidebar").innerHTML = `
<div class="section"><div class="section-title">Designs</div><div class="field"><select id="design" class="style-select" aria-label="Design"><option value="default">Default</option><option value="ll">Last layer · 3×3</option></select></div><div class="field"><label class="field-label" for="puzzle-size">FTO size</label><select id="puzzle-size" class="style-select">${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}">${n}×${n}${n === 1 ? " · octahedron" : ""}</option>`).join("")}</select></div></div>
<div class="section"><div class="section-title">Display</div>
${range("pixels", "Image size", 100, 6000, 10)}${range("padding", "Padding size", -80, 400)}
<div class="scheme-row"><span class="scheme-face-label">Background</span><div id="background-picker"></div></div>
${range("gap", "Sticker:border ratio", 0.01, 1, 0.005)}
<div class="control-group backsticker-section">${toggle("backstickers", "Backstickers")}
<div id="back-controls">
<div id="ll-back-controls" class="field"><label class="field-label" for="backsticker-style">Backsticker style</label><select id="backsticker-style" class="style-select"><option value="normal">Normal</option><option value="folded">Folded</option></select></div>
${range("backGap", "Sticker:border ratio", 0.01, 1, 0.005)}
${range("backScale", "Size", 0.05, 4, 0.01)}
<div id="normal-back-controls">
${range("outward", "Spread", 0, 10, 0.01)}
<div id="back-depth">${range("backward", "Depth", -10, 10, 0.01)}</div>
${range("opacity", "Opacity", 0, 1, 0.01)}</div>
<div id="folded-back-controls">${range("foldOpacity", "Opacity", 0, 1, 0.01)}
<details class="control-group"><summary>Back face position</summary>${range("backX", "Back X", -400, 400)}${range("backY", "Back Y", -400, 400)}${range("backZ", "Back Z", -400, 400)}</details></div></div></div>
<div id="ll-controls">${range("sideAngle", "Side opening (°)", 0, 70.5, 0.5)}${toggle("solidBottom", "Solid bottom")}${range("topOpacity", "Top face opacity", 0, 1, 0.01)}
<details class="control-group"><summary>Top face position</summary>${range("topX", "X", -1600, 1600)}${range("topY", "Y", -1600, 1600)}${range("topZ", "Z", -1600, 1600)}</details></div>
<details class="control-group"><summary>View & rotation</summary><div class="field"><label class="field-label" for="rotation-mode">Rotation mode</label><select id="rotation-mode" class="style-select"><option value="relative">Relative</option><option value="absolute">Absolute</option></select></div>${range("rotationX", "X", -720, 720, 0.1)}${range("rotationY", "Y", -720, 720, 0.1)}${range("rotationZ", "Z", -720, 720, 0.1)}<div id="perspective-control">${range("fov", "Perspective", 5, 120)}</div><div class="view-actions"><button id="reset-view" class="btn btn-secondary">Reset view</button><button id="top-view" class="btn btn-secondary">Top view</button></div></details>
<button id="reset-display" class="btn btn-secondary">Reset to Default</button></div>
<div class="section"><div class="section-title">Color Scheme</div><div class="scheme-mode-seg"><button id="classical" class="scheme-mode-btn active">Classical</button><button id="custom" class="scheme-mode-btn">Custom</button></div><div id="scheme-grid"></div>
<div class="scheme-row"><span class="scheme-face-label">Border</span><div id="body-picker"></div></div>
<div class="scheme-row"><span class="scheme-face-label">Back border</span><div id="back-border-picker"></div></div>
<button id="reset-colors" class="btn btn-secondary">Reset to Default</button></div>
<div class="section"><div class="section-title">Export</div><div class="export-tab-group"><div class="export-tab-label">Format</div><div class="export-tab-row">${["svg", "png", "jpeg", "bmp"].map((f) => `<button class="export-tab" data-format="${f}">${f.toUpperCase()}</button>`).join("")}</div></div><div class="export-action-row"><button class="btn btn-export" id="do-export">Download Image</button><button class="btn btn-export" id="do-copy">Copy to Clipboard</button><button class="btn btn-export" id="do-share">Share Link</button></div></div>`;
$("sidebar").classList.remove("hidden");
$("canvas-inner").innerHTML =
  '<div id="default-host"></div><div id="ll-host"></div>';
$("mode-toggle-wrap").innerHTML =
  '<button class="mode-toggle-btn" id="mode-toggle-btn">SETUP</button><button class="mode-dropdown-btn" id="mode-dropdown-btn" aria-label="Input mode">▾</button><div class="mode-dropdown-menu" id="mode-dropdown-menu"><button class="mode-dropdown-item" id="setup-mode">Setup Move</button><button class="mode-dropdown-item" id="alg-mode">Alg (inverse)</button></div>';
$("scramble-input").value = input;
$("scramble-input").placeholder = "R U R’ U’ · r · Rs · {U,F}";
function fitPreview() {
  const box = $("viewport-canvas").getBoundingClientRect();
  const side = Math.max(120, Math.min(600, box.width - 40, box.height - 40));
  $("canvas-inner").style.width = side + "px";
  $("canvas-inner").style.height = side + "px";
  $("canvas-inner").dataset.imageSize =
    settings.pixels + " × " + settings.pixels;
}
new ResizeObserver(fitPreview).observe($("viewport-canvas"));
let paddingTimer;
function showPadding() {
  clearTimeout(paddingTimer);
  $("canvas-inner").classList.add("configuring-padding");
}
function hidePadding() {
  paddingTimer = setTimeout(
    () => $("canvas-inner").classList.remove("configuring-padding"),
    500,
  );
}
for (const el of [$("padding-slider"), $("padding-input")]) {
  el.addEventListener("focus", showPadding);
  el.addEventListener("input", showPadding);
  el.addEventListener("pointerdown", showPadding);
  el.addEventListener("blur", hidePadding);
  el.addEventListener("pointerup", () => {
    if (document.activeElement !== el) hidePadding();
  });
}
const viewer = new Viewer($("default-host"), editSticker, () => save());
let toastTimer;
function flashBtn(message, warning = false) {
  const toast = $("toast");
  toast.textContent = message;
  toast.className = warning ? "toast show toast-warn" : "toast show";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
}
function save() {
  try {
    localStorage.setItem(
      "draw-a-fto-v1",
      JSON.stringify({
        settings,
        input,
        mode,
        stickers: state,
        custom,
        fill,
        recents,
        llState: ll?.getFacelets(),
        llPalette: ll?.getPalette(),
        llView: ll?.getView(),
        view: viewer.controls.rotation.toArray(),
        radius: viewer.controls.radius,
      }),
    );
  } catch {}
}
function llColors() {
  return ["U", "F", "BR", "BL", "D", "B", "R", "L"].map(
    (name) =>
      settings.colors[
        FACES.findIndex((f) =>
          f.normal.every(
            (x, i) =>
              x ===
              DEFAULT_CIF_FRAME.normals[
                FACES.findIndex((f) => f.name === name)
              ][i],
          ),
        )
      ],
  );
}
let llControls, bridge;
function initLL() {
  if (ll) return;
  ll = window.createFtoViewer($("ll-host"), {
    keyboard: false,
    externalControls: true,
    resolveAlgorithm: resolveInputAlgorithm,
    faceColors: llColors(),
    onPaint: (_, _color, facelet) => {
      const sticker = state.find(
        (candidate) => bridge.faceletFor(candidate) === facelet,
      );
      if (sticker) editSticker(sticker);
      // The editor owns the paint state for both renderers.
      return false;
    },
    onFacelets: () => {
      if (!llUpdating) save();
    },
  });
  bridge = createStateBridge(ll.getSlotCenters());
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
  camera.position.set(0, 0, 10);
  llControls = new ViewControls(camera, $("ll-host").querySelector("canvas"), {
    mode: "legacy",
  });
  llControls.rotation.fromArray(ll.getView());
  llControls.addEventListener("change", () => {
    ll.setView(llControls.rotation.toArray(), llControls.radius / 10);
    save();
  });
  llControls.addEventListener("tap", (e) => {
    if (e.button === 0) ll.paintTap(e.x, e.y, e.shiftKey, e.ctrlKey);
  });
}
function syncLL() {
  if (!ll) return;
  ll.setFaceColors(llColors());
  const folded = settings.backstickers && settings.fold;
  ll.setBackstickers(
    settings.backstickers,
    settings.outward,
    settings.backward,
  );
  ll.setBackLayerFoldEnabled(
    folded,
    settings.backX,
    settings.backY,
    settings.backZ,
  );
  ll.setBorder(settings.body, settings.backBorder ?? defaults.backBorder);
  ll.setSolidBottom(settings.solidBottom);
  ll.setMuted(custom && settings.mute);
  ll.setTopFaceOpacity(settings.topOpacity);
  ll.setSideAngle(settings.sideAngle);
  ll.setBackOpacity(settings.opacity);
  ll.setFoldedBackOpacity(settings.foldOpacity);
  ll.setStickerRatios(settings.gap, settings.backGap, settings.backScale);
  for (const axis of ["X", "Y", "Z"])
    ll[`setTopFace${axis}Offset`](settings["top" + axis]);
}
function draw() {
  fitPreview();
  const isLL = settings.design === "ll";
  $("default-host").hidden = isLL;
  $("ll-host").hidden = !isLL;
  $("back-controls").hidden = !settings.backstickers;
  $("perspective-control").hidden = isLL;
  $("mode-toggle-btn").textContent = mode === "setup" ? "SETUP" : "ALG";
  $("ll-controls").hidden = !isLL;
  $("ll-back-controls").hidden = !isLL;
  $("backsticker-style").value = settings.fold ? "folded" : "normal";
  $("normal-back-controls").hidden = isLL && settings.fold;
  $("folded-back-controls").hidden = !isLL || !settings.fold;
  $("top-view").hidden = isLL;
  $("puzzle-size").disabled = isLL;
  $("puzzle-size").value = settings.size;
  $("design").value = settings.design;
  $("setup-mode").classList.toggle("active", mode === "setup");
  $("alg-mode").classList.toggle("active", mode === "alg");
  document
    .querySelectorAll("[data-format]")
    .forEach((b) =>
      b.classList.toggle("active", b.dataset.format === settings.format),
    );
  $("ctb-undo").disabled = !undo.length;
  $("ctb-redo").disabled = !redo.length;
  $("canvas-inner").style.background =
    settings.background === "transparent" ? "" : settings.background;
  $("scheme-grid").hidden = custom;
  $("reset-colors").hidden = custom;
  $("fill-mute-btn").classList.toggle("active", settings.mute);
  if (isLL) {
    initLL();
    const frame = bridge.frame(state, settings.colors, custom);
    ll.batch(() => {
      ll.setPalette(frame.palette);
      llUpdating = true;
      try {
        ll.setFacelets(frame.facelets);
      } finally {
        llUpdating = false;
      }
      syncLL();
      ll.setPadding(settings.padding);
      ll.setPreviewPixels(settings.pixels);
    });
  } else {
    viewer.update(settings.size, state, {
      ...settings,
      custom,
      mute: custom && settings.mute,
    });
    viewer.resize();
  }
  save();
}
function snapshot() {
  undo.push(structuredClone(state));
  redo = [];
}
function history(back = true) {
  const from = back ? undo : redo,
    to = back ? redo : undo;
  if (!from.length) return;
  to.push(structuredClone(state));
  state = from.pop();
  draw();
}
let applyTimer;
function apply() {
  clearTimeout(applyTimer);
  try {
    const inks = new Map(
      state.filter((s) => s.fill).map((s) => [s.id, s.fill]),
    );
    const base = solvedState(settings.size).map((s) =>
      inks.has(s.id) ? { ...s, fill: inks.get(s.id) } : s,
    );
    const next = execute(base, input, mode === "alg", settings.size);
    if (JSON.stringify(next) !== JSON.stringify(state)) {
      snapshot();
      state = next;
    }
    $("scramble-input").removeAttribute("aria-invalid");
    $("scramble-input").removeAttribute("title");
    draw();
  } catch (e) {
    $("scramble-input").setAttribute("aria-invalid", "true");
    $("scramble-input").title = e.message;
    flashBtn(e.message, true);
    save();
  }
}
function selectFillColor(color, syncPicker = true) {
  fill = color === "transparent" ? "#00000000" : color.toLowerCase();
  if (syncPicker) fillPicker.setColor(fill, true);
  setTool("fill");
  save();
}
function editSticker(sticker, event) {
  if (!custom || tool === "orbit" || (event && event.button !== 0)) return;
  if (tool === "pick") {
    selectFillColor(sticker.fill ?? settings.colors[sticker.color]);
    return;
  }
  const nextFill = tool === "unfill" ? undefined : fill;
  if (sticker.fill?.toLowerCase() === nextFill) return;
  snapshot();
  state = state.map((item) =>
    item.id === sticker.id ? { ...item, fill: nextFill } : item,
  );
  if (tool === "fill") {
    recents = [
      fill,
      ...recents.filter((color) => color.toLowerCase() !== fill),
    ].slice(0, 6);
    updateRecents();
  }
  draw();
}
function updateRecents() {
  for (let i = 0; i < 6; i++) {
    const slot = $("ctb-recent-" + i);
    const color = recents[i];
    slot.disabled = !color;
    slot.classList.toggle("empty", !color);
    slot.classList.toggle(
      "active-recent",
      tool === "fill" && color?.toLowerCase() === fill,
    );
    slot.style.background = color ?? "";
  }
}
for (let i = 0; i < 6; i++) {
  $("ctb-recent-" + i).onclick = () => {
    if (recents[i]) selectFillColor(recents[i]);
  };
}
function setTool(value) {
  tool = value;
  for (const [id, toolName] of [
    ["fill-mode-btn", "fill"],
    ["fill-pick-btn", "pick"],
    ["fill-unfill-btn", "unfill"],
  ]) {
    $(id).classList.toggle("active", tool === toolName);
    $(id).setAttribute("aria-pressed", String(tool === toolName));
  }
  $("viewport-canvas").dataset.paintTool = tool;
  updateRecents();
  if (ll) ll.setMode(tool === "orbit" ? "pan" : "paint");
}
let openPicker;
$("viewport-canvas").addEventListener("pointerdown", () => openPicker?.hide(), {
  capture: true,
});
function picker(element, color, onChange) {
  const p = Pickr.create({
    el: element,
    theme: "nano",
    defaultRepresentation: "RGBA",
    default: color === "transparent" ? "rgba(0,0,0,0)" : color,
    components: {
      preview: true,
      opacity: true,
      hue: true,
      interaction: {
        hex: false,
        rgba: false,
        input: true,
        save: false,
        clear: false,
      },
    },
  });
  const button = p.getRoot().button;
  const name =
    button.closest(".scheme-row")?.querySelector(".scheme-face-label")
      ?.textContent ?? "Fill";
  button.setAttribute("aria-label", name + " color");
  p.on("change", (c) => {
    p.applyColor(true);
    onChange(c ? c.toHEXA().toString() : "transparent");
  });
  p.on("show", () => {
    if (openPicker !== p) openPicker?.hide();
    openPicker = p;
    button.classList.add("pcr-open");
  });
  p.on("hide", () => {
    if (openPicker === p) openPicker = undefined;
    button.classList.remove("pcr-open");
  });
  return p;
}
const fillPicker = picker("#fill-pickr-el", fill, (color) =>
  selectFillColor(color, false),
);
const colorPickers = FACES.map((face, index) => {
  const name = FACES.find((f) =>
    DEFAULT_CIF_FRAME.normals[FACES.findIndex((x) => x.name === f.name)].every(
      (n, k) => n === face.normal[k],
    ),
  ).name;
  const row = document.createElement("div");
  row.className = "scheme-row";
  row.innerHTML = `<span class="scheme-face-label">${name}</span><div id="color-${index}"></div>`;
  $("scheme-grid").append(row);
  return picker("#color-" + index, settings.colors[index], (color) => {
    settings.colors[index] = color;
    draw();
  });
});
const borderPicker = picker("#body-picker", settings.body, (color) => {
  settings.body = color;
  draw();
});
const backBorderPicker = picker(
  "#back-border-picker",
  settings.backBorder ?? defaults.backBorder,
  (color) => {
    settings.backBorder = color;
    draw();
  },
);
const bgPicker = picker("#background-picker", settings.background, (color) => {
  settings.background =
    color.endsWith("00") && color.length === 9 ? "transparent" : color;
  draw();
});
for (const key of Object.keys(settings)) {
  const slider = $(key + "-slider"),
    number = $(key + "-input"),
    check = $(key);
  if (slider) {
    for (const el of [slider, number])
      el.addEventListener("input", () => {
        if (!Number.isFinite(el.valueAsNumber)) return;
        const value = Math.max(
          Number(el.min),
          Math.min(Number(el.max), el.valueAsNumber),
        );
        if (key.startsWith("rotation")) {
          const axis = key.slice(-1).toLowerCase(),
            control = settings.design === "ll" ? llControls : viewer.controls;
          const vector = new THREE.Vector3();
          vector[axis] = 1;
          const q = new THREE.Quaternion().setFromAxisAngle(
            vector,
            ((value - settings[key]) * Math.PI) / 180,
          );
          if (settings.rotationMode === "relative")
            control.rotation.premultiply(q);
          else control.rotation.multiply(q);
          control.update();
        }
        settings[key] = value;
        slider.value = number.value = value;
        draw();
      });
  } else if (check?.type === "checkbox")
    check.onchange = () => {
      settings[key] = check.checked;
      if (key === "solidBottom" && settings.design === "ll") {
        ll.setSolidBottom(check.checked);
        save();
      } else {
        draw();
      }
    };
}
$("rotation-mode").value = settings.rotationMode;
$("backsticker-style").onchange = (event) => {
  settings.fold = event.target.value === "folded";
  draw();
};
$("rotation-mode").onchange = () => {
  settings.rotationMode = $("rotation-mode").value;
  save();
};
$("puzzle-size").onchange = () => {
  settings.size = Number($("puzzle-size").value);
  state = solvedState(settings.size);
  undo = [];
  redo = [];
  apply();
};
$("design").onchange = () => {
  settings.design = $("design").value;
  if (settings.design === "ll") {
    settings.size = 3;
    if (state.length !== 72) state = solvedState(3);
  } else if (state.length !== 8 * settings.size ** 2)
    state = solvedState(settings.size);
  draw();
};
$("scramble-input").oninput = (e) => {
  input = e.target.value;
  clearTimeout(applyTimer);
  applyTimer = setTimeout(apply, 140);
};
$("scramble-input").onkeydown = (e) => {
  if (e.key === "Enter") apply();
};
function chooseMode(value) {
  mode = value;
  $("mode-dropdown-menu").classList.remove("open");
  apply();
}
$("setup-mode").onclick = () => chooseMode("setup");
$("alg-mode").onclick = () => chooseMode("alg");
$("mode-toggle-btn").oncontextmenu = (e) => {
  e.preventDefault();
  chooseMode(mode === "setup" ? "alg" : "setup");
};
document.addEventListener("click", (e) => {
  if (!$("mode-toggle-wrap").contains(e.target))
    $("mode-dropdown-menu").classList.remove("open");
});
$("mode-toggle-btn").onclick = () =>
  chooseMode(mode === "setup" ? "alg" : "setup");
$("mode-dropdown-btn").onclick = () =>
  $("mode-dropdown-menu").classList.toggle("open");
$("reset-view").onclick = () =>
  settings.design === "ll"
    ? (ll.resetView(),
      llControls.rotation.fromArray(ll.getView()),
      (llControls.radius = 10),
      llControls.update())
    : viewer.resetView();
$("top-view").onclick = () => viewer.topView();
$("reset-display").onclick = () => {
  for (const k of Object.keys(defaults))
    if (
      !["size", "design", "colors", "body", "backBorder", "format"].includes(k)
    )
      settings[k] = defaults[k];
  syncInputs();
  bgPicker.setColor(
    settings.background === "transparent"
      ? "rgba(0,0,0,0)"
      : settings.background,
  );
  draw();
};
function syncInputs() {
  for (const k of Object.keys(settings)) {
    if ($(k + "-input"))
      $(k + "-input").value = $(k + "-slider").value = settings[k];
    if ($(k)?.type === "checkbox") $(k).checked = settings[k];
  }
}
$("reset-colors").onclick = () => {
  settings.colors = [...defaults.colors];
  settings.body = defaults.body;
  settings.backBorder = defaults.backBorder;
  borderPicker.setColor(settings.body, true);
  backBorderPicker.setColor(settings.backBorder, true);
  colorPickers.forEach((p, i) => p.setColor(settings.colors[i]));
  draw();
};
const mobileSidebar = matchMedia("(max-width: 768px)");
function setSidebarOpen(open) {
  $("sidebar").classList.toggle("hidden", !open);
  $("floating-export-btn").style.display = open ? "none" : "flex";
  $("hamburger-btn").setAttribute("aria-expanded", String(open));
}
setSidebarOpen(!mobileSidebar.matches);
mobileSidebar.addEventListener("change", (event) =>
  setSidebarOpen(!event.matches),
);
$("hamburger-btn").onclick = () =>
  setSidebarOpen($("sidebar").classList.contains("hidden"));
document.addEventListener("click", (event) => {
  if (
    mobileSidebar.matches &&
    !$("sidebar").contains(event.target) &&
    !$("hamburger-btn").contains(event.target)
  )
    setSidebarOpen(false);
});
function setCustom(value) {
  custom = value;
  $("custom-toolbar").style.display = value ? "" : "none";
  $("custom").classList.toggle("active", value);
  $("classical").classList.toggle("active", !value);
  if (!value) setTool("orbit");
  draw();
}
$("custom").onclick = () => setCustom(true);
$("classical").onclick = () => setCustom(false);
$("fill-mode-btn").onclick = () => setTool(tool === "fill" ? "orbit" : "fill");
$("fill-pick-btn").onclick = () => setTool(tool === "pick" ? "orbit" : "pick");
$("fill-unfill-btn").onclick = () =>
  setTool(tool === "unfill" ? "orbit" : "unfill");
$("fill-reset-btn").onclick = () => {
  if (!state.some((sticker) => sticker.fill)) return;
  snapshot();
  state = state.map(({ fill, ...s }) => s);
  draw();
};
$("fill-mute-btn").onclick = () => {
  settings.mute = !settings.mute;
  draw();
};
$("ctb-undo").onclick = () => history();
$("ctb-redo").onclick = () => history(false);
for (const b of document.querySelectorAll("[data-format]"))
  b.onclick = () => {
    settings.format = b.dataset.format;
    draw();
  };
$("ctx-format-select").onchange = (e) => {
  settings.format = e.target.value;
  draw();
};

async function rasterize(svg, format = "png") {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (format === "jpeg") {
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(image, 0, 0);
    if (format === "bmp") return createBMP32(canvas);
    return await new Promise((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Image export failed"))),
        format === "jpeg" ? "image/jpeg" : "image/png",
      ),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
function currentSVG() {
  return settings.design === "ll"
    ? ll.exportSVG(settings.pixels, settings.padding, settings.background)
    : viewer.svg();
}
async function svgExport(svg) {
  const { optimizeSVG } = await import("./optimize-svg.js");
  return optimizeSVG(svg);
}
function triggerDownload(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function download() {
  try {
    const svg = currentSVG(),
      fmt = settings.format;
    const blob =
      fmt === "svg"
        ? new Blob([await svgExport(svg)], { type: "image/svg+xml" })
        : await rasterize(svg, fmt);
    triggerDownload(
      blob,
      `fto-${settings.size}x${settings.size}.${fmt === "jpeg" ? "jpg" : fmt}`,
    );
    flashBtn("Image downloaded");
  } catch (e) {
    flashBtn(e.message);
  }
}
async function copy() {
  try {
    const svg = currentSVG();
    if (settings.format === "svg") {
      const text = svgExport(svg).then((source) =>
        new Blob([source], { type: "text/plain" }),
      );
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": text })]);
      flashBtn("SVG copied");
      return;
    }
    const blob = rasterize(svg, "png");
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    flashBtn("Image copied");
  } catch (e) {
    flashBtn("Clipboard unavailable: " + e.message);
  }
}
$("do-export").onclick = download;
$("do-copy").onclick = copy;
$("ctx-download").onclick = download;
$("ctx-copy").onclick = copy;
function share() {
  const url = new URL(location.href);
  url.search = "";
  url.searchParams.set(
    "state",
    JSON.stringify({
      settings,
      input,
      mode,
      stickers: state,
      custom,
      fill,
      recents,
      llState: ll?.getFacelets(),
      llPalette: ll?.getPalette(),
      llView: ll?.getView(),
      view: viewer.controls.rotation.toArray(),
      radius: viewer.controls.radius,
    }),
  );
  navigator.clipboard.writeText(url.href).then(
    () => flashBtn("Share link copied"),
    () => flashBtn("Clipboard unavailable"),
  );
}
$("do-share").onclick = share;
$("ctx-api-link").textContent = "Copy Share Link";
$("ctx-api-link").onclick = share;
$("ctx-sheets-formula").hidden = true;

let floatingCopy = false;
$("feb-action-btn").onclick = () => (floatingCopy ? copy() : download());
$("feb-split-btn").onclick = () => {
  $("feb-dropdown").style.display =
    $("feb-dropdown").style.display === "none" ? "" : "none";
};
for (const b of document.querySelectorAll(".feb-option"))
  b.onclick = () => {
    floatingCopy = b.dataset.mode === "copy";
    $("feb-action-icon").src = floatingCopy
      ? "./img/copy.svg"
      : "./img/download.svg";
    $("feb-dropdown").style.display = "none";
  };
$("feb-action-btn").ondblclick = () => {
  floatingCopy = !floatingCopy;
};
document.addEventListener("keydown", (e) => {
  if (e.target.closest("input,textarea,select,[contenteditable=true]")) return;
  if (e.ctrlKey || e.metaKey) {
    if (["s", "c", "z", "y"].includes(e.key.toLowerCase())) e.preventDefault();
    if (e.key.toLowerCase() === "s") download();
    if (e.key.toLowerCase() === "c") copy();
    if (e.key.toLowerCase() === "z") history(!e.shiftKey);
    if (e.key.toLowerCase() === "y") history(false);
  } else if (custom && /^[1-6]$/.test(e.key))
    $("ctb-recent-" + (Number(e.key) - 1)).click();
});
$("viewport-canvas").addEventListener("contextmenu", (e) => {
  if (e.shiftKey) {
    e.preventDefault();
    $("ctx-menu").style.cssText =
      `display:block;left:${e.clientX}px;top:${e.clientY}px`;
  }
});
document.addEventListener(
  "click",
  () => ($("ctx-menu").style.display = "none"),
);
import { createBMP32 } from "./exports.js";
import { initBulk } from "./bulk.js";
initLL();
// Keep bulk exports bound to the current input direction and current settings object.
initBulk({
  settings,
  getBridge: () => bridge,
  getState: () => state,
  getCustom: () => custom,
  getMode: () => mode,
  setLLUpdating: (value) => {
    llUpdating = value;
  },
  parseAlgorithm,
  execute,
  solvedState,
  viewer,
  ll,
  getLL: () => ll,
  resolveInputAlgorithm,
  invertInputAlgorithm,
  rasterize,
  triggerDownload,
  flashBtn,
});
try {
  const restored = params.has("state")
    ? JSON.parse(params.get("state"))
    : initialSaved;
  if (restored?.stickers?.length === 8 * settings.size ** 2)
    state = restored.stickers;
  if (restored?.view?.length === 4)
    viewer.controls.rotation.fromArray(restored.view).normalize();
  if (Number.isFinite(restored?.radius))
    viewer.controls.radius = restored.radius;
  viewer.controls.update();
  if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(restored?.fill ?? "")) {
    fill = restored.fill.toLowerCase();
    fillPicker.setColor(fill, true);
  }
  if (restored?.recents) {
    recents = restored.recents;
    updateRecents();
  }
  if (restored?.llState) {
    if (restored.llPalette) ll.setPalette?.(restored.llPalette);
    ll.setFacelets(restored.llState);
  }
  if (restored?.custom) {
    custom = true;
    $("custom-toolbar").style.display = "";
    $("custom").classList.add("active");
    $("classical").classList.remove("active");
  }
  if (restored?.llView) {
    ll.setView(restored.llView);
    llControls.rotation.fromArray(restored.llView);
  }
} catch {}
setTool("orbit");
draw();
window.drawFTO = {
  viewer,
  get settings() {
    return settings;
  },
  get state() {
    return state;
  },
  get ll() {
    return ll;
  },
  parseAlgorithm,
  execute,
  currentSVG,
};
