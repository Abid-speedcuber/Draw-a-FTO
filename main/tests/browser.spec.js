import { test, expect } from "@playwright/test";
test("renders both designs, all sizes, notation and image exports", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log("PAGE ERROR", e.message);
  });
  await page.goto("/");
  await page.waitForFunction(() => window.drawFTO);
  await expect(page.locator("#default-host canvas")).toBeVisible();
  for (const size of [1, 2, 3, 4, 5, 6]) {
    await page.selectOption("#puzzle-size", String(size));
    expect(await page.evaluate(() => window.drawFTO.state.length)).toBe(
      8 * size * size,
    );
  }
  await page.selectOption("#puzzle-size", "3");
  await page.locator("#backstickers").locator("..").click();
  await page.fill("#padding-input", "25");
  await page.fill("#scramble-input", "{U,F} R U r' Rs Lw M E S N BR BL'");
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(localStorage.getItem("draw-a-fto-v1")).input,
      ),
    )
    .toBe(await page.locator("#scramble-input").inputValue());
  const download = page.waitForEvent("download");
  await page.locator("[data-format=svg]").click();
  await page.click("#do-export");
  expect((await download).suggestedFilename()).toBe("fto-3x3.svg");
  await page.selectOption("#design", "ll");
  await expect(page.locator("#ll-host canvas")).toBeVisible();
  expect(
    await page.evaluate(() => window.drawFTO.currentSVG().includes("<polygon")),
  ).toBe(true);
  await page.fill("#scramble-input", "R U R' U'");
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(localStorage.getItem("draw-a-fto-v1")).input,
      ),
    )
    .toBe(await page.locator("#scramble-input").inputValue());
  await page.click("#bulk-export-btn");
  await page.fill("#bulk-text-input", "R U\nR' U'");
  const zip = page.waitForEvent("download");
  await page.click("#bulk-text-export");
  expect((await zip).suggestedFilename()).toBe("bulk-export.zip");
  expect(errors).toEqual([]);
});

test("Custom paint follows Pickr, recent colors, and undo in both designs", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => window.drawFTO);
  await page.click("#custom");
  const fillSwatch = page.getByRole("button", {
    name: "Fill color",
    exact: true,
  });
  const picker = page.locator(".pcr-app.visible");
  const fillTool = page.locator("#fill-mode-btn");
  const paint = async (design, dy = 0) => {
    const box = await page.locator(`#${design}-host canvas`).boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 + dy);
  };
  const fills = () =>
    page.evaluate(() =>
      window.drawFTO.state.flatMap((sticker) => sticker.fill ?? []),
    );
  const color = "#12bcde80";
  await fillSwatch.click();
  await expect(picker.locator(".pcr-result")).toHaveValue(/^rgba\(/i);
  await expect(
    picker.locator(".pcr-save:visible, .pcr-type:visible"),
  ).toHaveCount(0);
  await picker.locator(".pcr-result").fill(color);
  await expect(fillTool).toHaveAttribute("aria-pressed", "true");
  const cursor = (design) =>
    page
      .locator(`#${design}-host canvas`)
      .evaluate((el) => getComputedStyle(el).cursor);
  expect(await cursor("default")).toContain("cursor-fill.svg");
  await paint("default");
  await expect(picker).toBeHidden();
  expect(await fills()).toEqual([color]);
  await expect(page.locator("#ctb-recent-0")).toHaveClass(/active-recent/);
  await page.click("#fill-pick-btn");
  await paint("default");
  await expect(fillTool).toHaveAttribute("aria-pressed", "true");
  expect(await fills()).toEqual([color]);
  await page.click("#fill-unfill-btn");
  await page.click("#fill-unfill-btn");
  await expect(page.locator("#fill-unfill-btn")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await page.click("#fill-unfill-btn");
  expect(await cursor("default")).toContain("cursor-unfill.svg");
  await paint("default");
  expect(await fills()).toEqual([]);
  await page.click("#ctb-undo");
  expect(await fills()).toEqual([color]);
  await page.click("#ctb-redo");
  expect(await fills()).toEqual([]);
  await page.click("#ctb-undo");
  await page.click("#classical");
  expect(await page.evaluate(() => window.drawFTO.viewer.settings.custom)).toBe(
    false,
  );
  await page.click("#custom");
  await page.reload();
  await expect(page.locator("#custom-toolbar")).toBeVisible();
  expect(await fills()).toEqual([color]);
  await page.selectOption("#design", "ll");
  await page.click("#fill-reset-btn");
  expect(await fills()).toEqual([]);
  await page.keyboard.press("1");
  await expect(fillTool).toHaveAttribute("aria-pressed", "true");
  const before = await page.evaluate(() => window.drawFTO.ll.getFacelets());
  expect(await cursor("ll")).toContain("cursor-fill.svg");
  await fillSwatch.click();
  await paint("ll", -30);
  await expect(picker).toBeHidden();
  expect(await fills()).toEqual([color]);
  expect(
    await page.evaluate(() => window.drawFTO.ll.getFacelets()),
  ).not.toEqual(before);
  await page.click("#ctb-undo");
  expect(await page.evaluate(() => window.drawFTO.ll.getFacelets())).toEqual(
    before,
  );
});

test("XLSX input generates a workbook with embedded images", async ({
  page,
}) => {
  const { default: XLSX } = await import("../src/xlsx-min.cjs");
  const { default: JSZip } = await import("../src/jszip-lib.cjs");
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([["R U", "R' U'"]]),
    "Cases",
  );
  await page.goto("/");
  await page.waitForFunction(() => window.drawFTO);
  await page.click("#bulk-export-btn");
  await page.click("[data-tab=xlsx]");
  await page.setInputFiles("#bulk-xlsx-file", {
    name: "cases.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from(XLSX.write(wb, { type: "buffer", bookType: "xlsx" })),
  });
  const promise = page.waitForEvent("download");
  await page.click("#bulk-xlsx-export-xlsx");
  const download = await promise;
  await download.saveAs("/tmp/draw-fto-cases.xlsx");
  const { readFile } = await import("node:fs/promises");
  const zip = await JSZip.loadAsync(await readFile("/tmp/draw-fto-cases.xlsx"));
  expect(
    Object.keys(zip.files).filter(
      (p) => p.startsWith("xl/media/") && p.endsWith(".png"),
    ).length,
  ).toBe(2);
});
test("both renderers agree on notation and preserve state across designs", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => window.drawFTO);
  const mismatches = await page.evaluate(async () => {
    const { createStateBridge } = await import("/src/state-bridge.js");
    const { solvedState } = await import("/src/simulator/puzzle.js");
    const { ll, settings, execute } = window.drawFTO;
    const bridge = createStateBridge(ll.getSlotCenters());
    const failures = [];
    for (const alg of [
      "U",
      "R",
      "F",
      "L",
      "B",
      "BR",
      "BL",
      "D",
      "r",
      "Rs",
      "M",
      "{R,F} R U r'",
      "R U R' U' F L B'",
    ]) {
      ll.resetPuzzle();
      ll.applyAlgorithmInstant(alg);
      const expected = bridge.frame(
        execute(solvedState(3), alg),
        settings.colors,
        false,
      ).facelets;
      if (JSON.stringify(expected) !== JSON.stringify(ll.getFacelets()))
        failures.push(alg);
    }
    return failures;
  });
  expect(mismatches).toEqual([]);
  await page.fill("#scramble-input", "R U R' U' F");
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(localStorage.getItem("draw-a-fto-v1")).input,
      ),
    )
    .toBe(await page.locator("#scramble-input").inputValue());
  const before = await page.evaluate(() =>
    JSON.stringify(window.drawFTO.state),
  );
  await page.selectOption("#design", "ll");
  await page.selectOption("#design", "default");
  expect(await page.evaluate(() => JSON.stringify(window.drawFTO.state))).toBe(
    before,
  );
});

test("auto input, visible padding, and independent front/back borders", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.waitForFunction(() => window.drawFTO);
  await expect(page.locator("#apply,#reset-puzzle,.stage-footer")).toHaveCount(
    0,
  );
  await expect(page.locator(".input-bar #bulk-export-btn")).toBeVisible();
  await expect(page.locator("#floating-export-btn")).toBeHidden();
  await page.click("#hamburger-btn");
  await expect(page.locator("#floating-export-btn")).toBeVisible();
  await page.click("#hamburger-btn");
  await page.fill("#scramble-input", "invalid");
  await expect(page.locator("#toast")).toHaveClass(/show/);
  await expect(page.locator("#scramble-input")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await page.fill("#scramble-input", "R U");
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(localStorage.getItem("draw-a-fto-v1")).input,
      ),
    )
    .toBe(await page.locator("#scramble-input").inputValue());
  const once = await page.evaluate(() => JSON.stringify(window.drawFTO.state));
  await page.fill("#scramble-input", "R U ");
  await expect
    .poll(() => page.evaluate(() => JSON.stringify(window.drawFTO.state)))
    .toBe(once);
  await page.fill("#scramble-input", "");
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(localStorage.getItem("draw-a-fto-v1")).input,
      ),
    )
    .toBe("");
  await page.selectOption("#puzzle-size", "1");
  expect(
    await page.evaluate(() => window.drawFTO.viewer.geometry.gap),
  ).toBeLessThan(1);
  await page.fill("#padding-input", "150");
  await expect(page.locator("#canvas-inner")).toHaveClass(
    /configuring-padding/,
  );
  await expect
    .poll(() =>
      page
        .locator("#canvas-inner")
        .evaluate((el) => getComputedStyle(el, "::after").opacity),
    )
    .toBe("1");
  await page.locator("#backstickers").locator("..").click();

  await page.fill("#backGap-input", "0.3");
  await page.fill("#backScale-input", "1.8");
  await page.fill("#outward-input", "6");
  expect(
    await page.evaluate(() => window.drawFTO.viewer.projection.outward),
  ).toBe(6);
  await page.getByRole("button", { name: "Border color", exact: true }).click();
  const result = page.locator(".pcr-app.visible .pcr-result");
  await result.fill("#ff00ff80");
  await result.press("Enter");
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.drawFTO.viewer.bodyMaterial.color.getHexString(),
      ),
    )
    .toBe("ff00ff");
  expect(
    await page.evaluate(() => window.drawFTO.currentSVG().includes("#ff00ff")),
  ).toBe(true);
  expect(
    await page.evaluate(() => window.drawFTO.viewer.bodyMaterial.opacity),
  ).toBeCloseTo(128 / 255);
  await expect(
    page.getByRole("spinbutton", { name: "Border opacity", exact: true }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Back border color", exact: true })
    .click();
  await result.fill("#12345640");
  await result.press("Enter");
  await expect
    .poll(() =>
      page.evaluate(() =>
        [
          ...new DOMParser()
            .parseFromString(window.drawFTO.currentSVG(), "image/svg+xml")
            .querySelectorAll('polygon[fill="#123456"]'),
        ].some(
          (poly) =>
            Math.abs(Number(poly.getAttribute("opacity")) - (0.6 * 64) / 255) <
            1e-6,
        ),
      ),
    )
    .toBe(true);
  await page.keyboard.press("Escape");
  await page.selectOption("#design", "ll");
  await expect(page.locator("#backstickers")).toBeChecked();
  await page.fill("#outward-input", "1");
  const geometry = () =>
    page.evaluate(() => {
      const svg = new DOMParser().parseFromString(
        window.drawFTO.currentSVG(),
        "image/svg+xml",
      );
      const originals = [];
      let copies = 0;
      for (const polygon of svg.querySelectorAll("polygon, path")) {
        const opacity = Number(polygon.getAttribute("opacity"));
        if (Math.abs(opacity - (0.6 * 64) / 255) < 1e-6) copies++;
        if (
          opacity < 0.5 ||
          Math.abs(opacity - 0.6) < 1e-6 ||
          !polygon.hasAttribute("points")
        )
          continue;
        const [first, ...rest] = polygon
          .getAttribute("points")
          .split(" ")
          .map((point) => point.split(",").map(Number));
        // Centering can shift the drawing, but must not reshape or remove the original stickers.
        originals.push(
          rest
            .map((point) =>
              point.map((value, axis) => (value - first[axis]).toFixed(4)),
            )
            .flat()
            .join(","),
        );
      }
      return { copies, originals: originals.sort() };
    });
  const withBackstickers = await geometry();
  expect(withBackstickers.copies).toBeGreaterThan(0);
  await page.locator("#backstickers").locator("..").click();
  const withoutBackstickers = await geometry();
  expect(withoutBackstickers.copies).toBe(0);
  expect(withoutBackstickers.originals).toEqual(withBackstickers.originals);
  const countBorderContours = () =>
    page.evaluate(() => {
      const svg = new DOMParser().parseFromString(
        window.drawFTO.currentSVG(),
        "image/svg+xml",
      );
      return [...svg.querySelectorAll('path[fill="#ff00ff"]')].reduce(
        (count, path) => count + path.getAttribute("d").split("M").length - 1,
        0,
      );
    });
  const hollowBorders = await countBorderContours();
  await page.locator("#solidBottom").locator("..").click();
  expect(await countBorderContours()).toBeGreaterThan(hollowBorders);
  await page.getByRole("button", { name: "Border color", exact: true }).click();
  const setBorderHex = async (color) => {
    await result.fill(color);
    await result.press("Tab");
  };
  await setBorderHex("#ff00ff00");
  expect(await countBorderContours()).toBe(0);
  await setBorderHex("#ff00ff80");
  expect(await countBorderContours()).toBeGreaterThan(hollowBorders);
  await page.locator("header").click({ position: { x: 110, y: 20 } });
  await page.locator("#solidBottom").locator("..").click();
  const center = await page.evaluate(() => {
    const svg = new DOMParser().parseFromString(
      window.drawFTO.currentSVG(),
      "image/svg+xml",
    );
    const points = [...svg.querySelectorAll("polygon, path")].flatMap((shape) =>
      (shape.getAttribute("points") ?? shape.getAttribute("d"))
        .split(/[ MLZ]+/).filter(Boolean)
        .map((point) => point.split(",").map(Number)),
    );
    return [0, 1].map(
      (axis) =>
        (Math.min(...points.map((p) => p[axis])) +
          Math.max(...points.map((p) => p[axis]))) /
        2,
    );
  });
  expect(center[0]).toBeCloseTo(300);
  expect(center[1]).toBeCloseTo(300);
  await page.locator("#backstickers").locator("..").click();
  await page.fill("#outward-input", "4");
  const frameDifference = await page.evaluate(() => {
    const canvas = document.querySelector("#ll-host canvas");
    const { width, height } = canvas;
    const rgba = canvas.getContext("2d").getImageData(0, 0, width, height).data;
    let left = width,
      right = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (rgba[(y * width + x) * 4 + 3] < 20) continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
    }
    const svg = new DOMParser().parseFromString(
      window.drawFTO.currentSVG(),
      "image/svg+xml",
    );
    const svgWidth = Number(svg.documentElement.getAttribute("width"));
    const xValues = [...svg.querySelectorAll("polygon, path")].flatMap((shape) =>
      (shape.getAttribute("points") ?? shape.getAttribute("d"))
        .split(/[ MLZ]+/).filter(Boolean)
        .map((point) => Number(point.split(",")[0])),
    );
    return Math.max(
      Math.abs(left / width - Math.min(...xValues) / svgWidth),
      Math.abs(right / width - Math.max(...xValues) / svgWidth),
    );
  });
  expect(frameDifference).toBeLessThan(0.015);
  await page.selectOption("#design", "default");
  await page.click("#reset-display");
  await page.selectOption("#puzzle-size", "3");
  await page.fill("#padding-input", "40");
  await page.locator("#sidebar").evaluate((el) => {
    el.scrollTop = 0;
  });
  await page.screenshot({
    path: "/tmp/draw-fto-sidebar-refined.png",
    timeout: 15000,
  });
  expect(errors).toEqual([]);
});

test("transparent borders reveal the original far stickers in preview and SVG", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => window.drawFTO);
  await expect(page.locator("#backstickers")).not.toBeChecked();
  const opaqueSvg = await page.evaluate(() => window.drawFTO.currentSVG());
  await page.getByRole("button", { name: "Border color", exact: true }).click();
  const picker = page.locator(".pcr-app.visible");
  await picker.locator(".pcr-result").fill("#080e1100");
  await page.locator("header").click({ position: { x: 110, y: 20 } });
  const revealed = await page.evaluate(async (before) => {
    const { viewer, settings, currentSVG } = window.drawFTO;
    const opaqueColors = new Set(
      [...before.matchAll(/fill="(#[\da-f]{6})"/gi)].map((match) => match[1]),
    );
    const rgbaColors = settings.colors
      .filter((color) => !opaqueColors.has(color.toLowerCase()))
      .map((color) =>
        [1, 3, 5]
          .map((index) => parseInt(color.slice(index, index + 2), 16))
          .join(","),
      );
    const counts = (source, width, height) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(source, 0, 0);
      const data = ctx.getImageData(0, 0, width, height).data;
      let pixels = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (
          data[i + 3] === 255 &&
          rgbaColors.includes(`${data[i]},${data[i + 1]},${data[i + 2]}`)
        )
          pixels++;
      }
      return pixels;
    };
    const preview = viewer.renderer.domElement;
    const previewPixels = counts(preview, preview.width, preview.height);
    const image = new Image();
    image.src = "data:image/svg+xml," + encodeURIComponent(currentSVG());
    await image.decode();
    return {
      previewPixels,
      exportPixels: counts(image, image.naturalWidth, image.naturalHeight),
    };
  }, opaqueSvg);
  expect(revealed.previewPixels).toBeGreaterThan(100);
  expect(revealed.exportPixels).toBeGreaterThan(100);
});

test("face and custom sticker opacity are independent of an opaque border", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => window.drawFTO);
  const picker = page.locator(".pcr-app.visible");
  const setColor = async (name, hex) => {
    await page.getByRole("button", { name, exact: true }).click();
    await picker.locator(".pcr-result").fill(hex);
    await page.locator("header").click({ position: { x: 110, y: 20 } });
  };
  const solidRedPixels = () =>
    page.evaluate(() => {
      const source = document.querySelector("#default-host canvas");
      const canvas = document.createElement("canvas");
      canvas.width = source.width;
      canvas.height = source.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(source, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (
          data[i] === 255 &&
          data[i + 1] === 64 &&
          data[i + 2] === 64 &&
          data[i + 3] === 255
        )
          count++;
      }
      return count;
    });
  const opaqueRed = await solidRedPixels();
  expect(opaqueRed).toBeGreaterThan(500);
  await page.getByRole("button", { name: "R color", exact: true }).click();
  const slider = picker.locator(".pcr-color-opacity .pcr-slider");
  const track = await slider.boundingBox();
  await slider.click({ position: { x: track.width / 4, y: track.height / 2 } });
  await expect.poll(solidRedPixels).toBeLessThan(opaqueRed / 4);
  await page.locator("header").click({ position: { x: 110, y: 20 } });
  await setColor("R color", "#ff4040");
  await expect.poll(solidRedPixels).toBe(opaqueRed);
  const alphaCoverage = () =>
    page.evaluate(async () => {
      const source = new Image();
      source.src =
        "data:image/svg+xml," + encodeURIComponent(window.drawFTO.currentSVG());
      await source.decode();
      const canvas = document.createElement("canvas");
      canvas.width = source.naturalWidth;
      canvas.height = source.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(source, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let translucentPixels = 0;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] >= 126 && data[i] <= 130) translucentPixels++;
      }
      return translucentPixels;
    });
  for (const design of ["default", "ll"]) {
    await page.selectOption("#design", design);
    await setColor("U color", "#fafafa");
    const before = await alphaCoverage();
    await setColor("U color", "#fafafa80");
    expect(await alphaCoverage()).toBeGreaterThan(before + 500);
  }
  await page.selectOption("#design", "default");
  await page.click("#custom");
  await setColor("Fill color", "#ff00ff40");
  await expect(page.locator("#fill-mode-btn")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const box = await page.locator("#default-host canvas").boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  expect(
    await page.evaluate(
      () =>
        window.drawFTO.state.filter(
          (s) => s.fill?.toLowerCase() === "#ff00ff40",
        ).length,
    ),
  ).toBe(1);
  expect(
    await page.evaluate(() =>
      window.drawFTO
        .currentSVG()
        .includes('fill="#ff00ff" opacity="0.25098039215686274"'),
    ),
  ).toBe(true);
});

test("output resolution changes canvas pixels without resizing the preview", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => window.drawFTO);
  for (const [design, host] of [
    ["default", "default"],
    ["ll", "ll"],
  ]) {
    await page.selectOption("#design", design);
    const canvas = page.locator(`#${host}-host canvas`);
    await page.fill("#pixels-input", "600");
    const dimensions = () =>
      canvas.evaluate((el) => ({
        display: el.getBoundingClientRect().width,
        resolution: el.width,
        interpolation: getComputedStyle(el).imageRendering,
      }));
    const normal = await dimensions();
    await page.fill("#pixels-input", "100");
    const low = await dimensions();
    expect(low.display).toBe(normal.display);
    expect(low.resolution).toBe(100);
    expect(low.interpolation).toBe("pixelated");
    expect(await page.evaluate(() => window.drawFTO.currentSVG())).toContain(
      'width="100" height="100"',
    );
  }
});

test("solid bottom leaves the near stickers visible at oblique angles", async ({
  page,
}) => {
  await page.goto("/");
  await page.selectOption("#design", "ll");
  for (const pitch of [-0.8, -0.35, 0.18]) {
    await page.evaluate((angle) => {
      const tilt = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(1, 0, 0),
        angle,
      );
      const yaw = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        0.24,
      );
      tilt.multiplySelf(yaw);
      window.drawFTO.ll.setView([tilt.x, tilt.y, tilt.z, tilt.w]);
    }, pitch);
    const open = await page.evaluate(() => window.drawFTO.currentSVG());
    await page.locator("#solidBottom").locator("..").click();
    const result = await page.evaluate(async (openSvg) => {
      const svg = new DOMParser().parseFromString(openSvg, "image/svg+xml");
      const image = new Image();
      image.src =
        "data:image/svg+xml," + encodeURIComponent(window.drawFTO.currentSVG());
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0);
      const live = document.querySelector("#ll-host canvas");
      const liveContext = live.getContext("2d");
      let checked = 0;
      let liveCovered = 0;
      let covered = 0;
      for (const triangle of svg.querySelectorAll("polygon")) {
        const hex = triangle.getAttribute("fill");
        if (hex === "#080e11") continue;
        const [a, b, c] = triangle
          .getAttribute("points")
          .split(" ")
          .map((point) => point.split(",").map(Number));
        const signedArea =
          (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (signedArea >= -20) continue;
        const x = (a[0] + b[0] + c[0]) / 3;
        const y = (a[1] + b[1] + c[1]) / 3;
        const pixel = ctx.getImageData(x, y, 1, 1).data;
        const livePixel = liveContext.getImageData(
          (x * live.width) / canvas.width,
          (y * live.height) / canvas.height,
          1,
          1,
        ).data;
        checked++;
        if (livePixel[0] === 8 && livePixel[1] === 14 && livePixel[2] === 17)
          liveCovered++;
        if (pixel[0] === 8 && pixel[1] === 14 && pixel[2] === 17) covered++;
      }
      return { checked, covered, liveCovered };
    }, open);
    expect(result.checked).toBeGreaterThan(3);
    expect(result.covered).toBe(0);
    expect(result.liveCovered).toBe(0);
    await page.locator("#solidBottom").locator("..").click();
  }
});

test("an opaque solid bottom has no seams over translucent stickers", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => window.drawFTO);
  await page.selectOption("#design", "ll");
  await page.getByRole("button", { name: "U color", exact: true }).click();
  await page.locator(".pcr-app.visible .pcr-result").fill("#ff909040");
  await page.locator("header").click({ position: { x: 110, y: 20 } });
  await page.locator("#solidBottom").locator("..").click();
  const sample = await page.evaluate(async () => {
    const tilt = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      -Math.PI / 2,
    );
    window.drawFTO.ll.setView([tilt.x, tilt.y, tilt.z, tilt.w]);
    const source = window.drawFTO.currentSVG();
    const svg = new DOMParser().parseFromString(source, "image/svg+xml");
    const contours = [...svg.querySelectorAll('path[fill="#080e11"][opacity="1"]')]
      .flatMap((path) => path.getAttribute("d").split("M").filter(Boolean))
      .map((d) => {
        const points = d.slice(0, -1).split("L").map((p) => p.split(",").map(Number));
        const area = Math.abs(points.reduce((sum, [x, y], i) => {
          const [nextX, nextY] = points[(i + 1) % points.length];
          return sum + x * nextY - y * nextX;
        }, 0));
        return { d, area };
      });
    const cap = contours.sort((a, b) => b.area - a.area)[0];
    const outline = new Path2D("M" + cap.d);
    const image = new Image();
    image.src = "data:image/svg+xml," + encodeURIComponent(source);
    await image.decode();
    const exported = document.createElement("canvas");
    exported.width = image.width;
    exported.height = image.height;
    const ctx = exported.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const live = document.querySelector("#ll-host canvas");
    const liveCtx = live.getContext("2d");
    let checked = 0;
    let leaks = 0;
    const isBorder = ([r, g, b, a]) =>
      r === 8 && g === 14 && b === 17 && a === 255;
    for (let y = 0; y < exported.height; y += 2) {
      for (let x = 0; x < exported.width; x += 2) {
        if (
          ![-3, 3].every((dx) =>
            [-3, 3].every((dy) => ctx.isPointInPath(outline, x + dx, y + dy)),
          )
        )
          continue;
        checked++;
        if (
          !isBorder(ctx.getImageData(x, y, 1, 1).data) ||
          !isBorder(
            liveCtx.getImageData(
              (x * live.width) / exported.width,
              (y * live.height) / exported.height,
              1,
              1,
            ).data,
          )
        )
          leaks++;
      }
    }
    return { checked, leaks };
  });
  expect(sample.checked).toBeGreaterThan(100);
  expect(sample.leaks).toBe(0);
});

test("last-layer sticker edges meet the border at oblique angles", async ({
  page,
}) => {
  await page.goto("/");
  await page.selectOption("#design", "ll");
  await page.fill("#pixels-input", "2660");
  const results = await page.evaluate(async () => {
    const tilt = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      -0.8,
    );
    tilt.multiplySelf(
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.24),
    );
    window.drawFTO.ll.setView([tilt.x, tilt.y, tilt.z, tilt.w]);
    const source = window.drawFTO.currentSVG();
    const svg = new DOMParser().parseFromString(source, "image/svg+xml");
    const green = window.drawFTO.settings.colors[3].slice(0, 7);
    const stickers = [...svg.querySelectorAll(`polygon[fill="${green}"]`)];
    const image = new Image();
    image.src = "data:image/svg+xml," + encodeURIComponent(source);
    await image.decode();
    const exported = document.createElement("canvas");
    exported.width = exported.height = image.width;
    exported.getContext("2d").drawImage(image, 0, 0);
    const live = document.querySelector("#ll-host canvas");
    return [live, exported].map((canvas) => {
      const { width, height } = canvas;
      const data = canvas.getContext("2d").getImageData(0, 0, width, height).data;
      let samples = 0;
      let gaps = 0;
      for (const sticker of stickers) {
        const points = sticker.getAttribute("points").split(" ").map((point) =>
          point.split(",").map((value) => (Number(value) * width) / image.width),
        );
        for (let edge = 0; edge < points.length; edge++) {
          const [x0, y0] = points[edge];
          const [x1, y1] = points[(edge + 1) % points.length];
          for (let step = 1; step < 32; step++) {
            const x = Math.floor(x0 + ((x1 - x0) * step) / 32);
            const y = Math.floor(y0 + ((y1 - y0) * step) / 32);
            if (x < 0 || y < 0 || x >= width || y >= height) continue;
            samples++;
            if (data[(y * width + x) * 4 + 3] < 254) gaps++;
          }
        }
      }
      return { samples, gaps };
    });
  });
  for (const { samples, gaps } of results) {
    expect(samples).toBeGreaterThan(60);
    expect(gaps).toBe(0);
  }
});

test("the opaque cap and side borders have no color seam at their join", async ({ page }) => {
  await page.goto("/");
  await page.selectOption("#design", "ll");
  await page.fill("#pixels-input", "2660");
  await page.getByRole("button", { name: "U color", exact: true }).click();
  await page.locator(".pcr-app.visible .pcr-result").fill("#ff909040");
  await page.locator("header").click({ position: { x: 110, y: 20 } });
  await page.locator("#solidBottom").locator("..").click();
  const results = await page.evaluate(async () => {
    const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.8);
    tilt.multiplySelf(
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.24),
    );
    window.drawFTO.ll.setView([tilt.x, tilt.y, tilt.z, tilt.w]);
    const source = window.drawFTO.currentSVG();
    const svg = new DOMParser().parseFromString(source, "image/svg+xml");
    const paths = [...svg.querySelectorAll('path[fill="#080e11"][opacity="1"]')];
    const border = paths.at(-1);
    const foreground = border.getAttribute("d");
    // The cap is the first contour of the foreground path. The side borders
    // share that path so the rasterizer resolves their joins in one fill.
    const cap = foreground.split("Z", 1)[0] + "Z";
    const corners = cap.slice(1, -1).split("L").map((p) => p.split(",").map(Number));
    const shell = new Path2D(foreground);
    const frontStickers = [...svg.querySelectorAll("polygon")]
      .filter((sticker) => border.compareDocumentPosition(sticker) & Node.DOCUMENT_POSITION_FOLLOWING)
      .map((sticker) => new Path2D("M" + sticker.getAttribute("points").replaceAll(" ", "L") + "Z"));
    const image = new Image();
    image.src = "data:image/svg+xml," + encodeURIComponent(source);
    await image.decode();
    const exported = document.createElement("canvas");
    exported.width = exported.height = image.width;
    const ctx = exported.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const live = document.querySelector("#ll-host canvas");
    return [live, exported].map((canvas) => {
      const { width, height } = canvas;
      const scale = image.width / width;
      const pixels = canvas.getContext("2d").getImageData(0, 0, width, height).data;
      let samples = 0;
      const leaks = [];
      corners.forEach(([x, y], index) => {
        const [endX, endY] = corners[(index + 1) % corners.length];
        const dx = endX - x, dy = endY - y;
        const length = Math.hypot(dx, dy);
        if (!length) return;
        for (let step = 1; step < 100; step++) {
          const px = x + dx * step / 100, py = y + dy * step / 100;
          const nx = -dy / length * 2 * scale, ny = dx / length * 2 * scale;
          if (!ctx.isPointInPath(shell, px + nx, py + ny) ||
              !ctx.isPointInPath(shell, px - nx, py - ny)) continue;
          const xPixel = Math.floor(px / scale), yPixel = Math.floor(py / scale);
          const overlapsSticker = frontStickers.some((sticker) =>
            [0, 0.5, 1].some((dx) => [0, 0.5, 1].some((dy) =>
              ctx.isPointInPath(sticker, (xPixel + dx) * scale, (yPixel + dy) * scale),
            )),
          );
          if (overlapsSticker) continue;
          const pixel = (yPixel * width + xPixel) * 4;
          samples++;
          if (pixels[pixel] !== 8 || pixels[pixel + 1] !== 14 ||
              pixels[pixel + 2] !== 17 || pixels[pixel + 3] !== 255) {
            leaks.push({ index, step, rgba: Array.from(pixels.slice(pixel, pixel + 4)) });
          }
        }
      });
      return { samples, leaks };
    });
  });
  for (const { samples, leaks } of results) {
    expect(samples).toBeGreaterThan(20);
    expect(leaks).toEqual([]);
  }
});
