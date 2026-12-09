// Adapted from Draw-a-Squan, including its XLSX image embedding.
export function initBulk({
  settings,
  getState,
  getBridge,
  getCustom,
  getMode,
  setLLUpdating,
  parseAlgorithm,
  execute,
  solvedState,
  viewer,
  ll,
  getLL,
  resolveInputAlgorithm,
  invertInputAlgorithm,
  rasterize,
  triggerDownload,
  flashBtn,
}) {
  ll = getLL();
  (function initBulkExport() {
    function loadVendor(name, path) {
      if (window[name]) return Promise.resolve(window[name]);
      return new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = path;
        script.onload = () => resolve(window[name]);
        script.onerror = () => reject(new Error("Could not load " + name));
        document.head.append(script);
      });
    }
    let _jszipPromise, _xlsxPromise;
    function getJSZip() {
      if (!_jszipPromise)
        _jszipPromise = loadVendor("JSZip", "./scripts/jszip.js");
      return _jszipPromise;
    }
    function getXLSX() {
      if (!_xlsxPromise) _xlsxPromise = loadVendor("XLSX", "./scripts/xlsx.js");
      return _xlsxPromise;
    }

    // ── helpers ──────────────────────────────────────
    function getCurrentSettings() {
      return {
        ...structuredClone(settings),
        custom: getCustom(),
        mute: getCustom() && settings.mute,
      };
    }
    function inputToHex(raw, s) {
      parseAlgorithm(raw, getMode() === "alg", s.size);
      return raw;
    }
    function svgStringForHex(raw, s) {
      const inks = new Map(
        getState()
          .filter((sticker) => sticker.fill)
          .map((sticker) => [sticker.id, sticker.fill]),
      );
      const base = solvedState(s.size).map((sticker) =>
        inks.has(sticker.id)
          ? { ...sticker, fill: inks.get(sticker.id) }
          : sticker,
      );
      const caseState = execute(base, raw, getMode() === "alg", s.size);
      if (s.design === "ll") {
        const before = ll.getFacelets(),
          palette = ll.getPalette();
        setLLUpdating(true);
        try {
          const frame = getBridge().frame(caseState, s.colors, s.custom);
          ll.setPalette(frame.palette);
          ll.setFacelets(frame.facelets);
          return ll.exportSVG(s.pixels, s.padding, s.background);
        } finally {
          ll.setPalette(palette);
          ll.setFacelets(before);
          setLLUpdating(false);
        }
      }
      viewer.update(s.size, caseState, s);
      try {
        return viewer.svg(s.pixels);
      } finally {
        viewer.update(settings.size, getState(), {
          ...settings,
          custom: getCustom(),
          mute: getCustom() && settings.mute,
        });
      }
    }
    const rasterizeBlob = rasterize;
    // ── modal wiring ─────────────────────────────────
    const overlay = document.getElementById("bulk-modal-overlay");
    const closeBtn = document.getElementById("bulk-modal-close");
    const openBtn = document.getElementById("bulk-export-btn");
    const tabs = document.querySelectorAll(".modal-tab");
    const panelText = document.getElementById("bulk-tab-text");
    const panelXlsx = document.getElementById("bulk-tab-xlsx");
    const warnOverlay = document.getElementById("bulk-warn-overlay");
    const warnList = document.getElementById("bulk-warn-list");
    const warnClose = document.getElementById("bulk-warn-close");
    const warnCancel = document.getElementById("bulk-warn-cancel");
    const warnProceed = document.getElementById("bulk-warn-proceed");
    const dropzone = document.getElementById("bulk-dropzone");
    const fileInput = document.getElementById("bulk-xlsx-file");
    const dropLabel = document.getElementById("bulk-dropzone-label");

    let pendingExportFn = null;
    let loadedXlsxFile = null;

    openBtn.addEventListener("click", () => {
      overlay.classList.add("open");
    });
    closeBtn.addEventListener("click", () => overlay.classList.remove("open"));
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) overlay.classList.remove("open");
    });

    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        tabs.forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        panelText.style.display = tab.dataset.tab === "text" ? "" : "none";
        panelXlsx.style.display = tab.dataset.tab === "xlsx" ? "" : "none";
      });
    });

    // warn modal
    function showWarn(invalids, onProceed) {
      warnList.replaceChildren(
        ...invalids.map((v) => {
          const li = document.createElement("li");
          li.textContent = v;
          return li;
        }),
      );
      warnOverlay.classList.add("open");
      pendingExportFn = onProceed;
    }
    warnClose.addEventListener("click", () => {
      warnOverlay.classList.remove("open");
      pendingExportFn = null;
    });
    warnCancel.addEventListener("click", () => {
      warnOverlay.classList.remove("open");
      pendingExportFn = null;
    });
    warnProceed.addEventListener("click", () => {
      warnOverlay.classList.remove("open");
      if (pendingExportFn) pendingExportFn();
    });

    // ── dropzone ─────────────────────────────────────
    dropzone.addEventListener("click", () => fileInput.click());
    dropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropzone.classList.add("dragover");
    });
    dropzone.addEventListener("dragleave", () =>
      dropzone.classList.remove("dragover"),
    );
    dropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
      const f = e.dataTransfer.files[0];
      if (f) setXlsxFile(f);
    });
    fileInput.addEventListener("change", () => {
      if (fileInput.files[0]) setXlsxFile(fileInput.files[0]);
    });

    function setXlsxFile(f) {
      loadedXlsxFile = f;
      dropLabel.textContent = f.name;
    }

    // ── TEXT EXPORT ───────────────────────────────────
    document
      .getElementById("bulk-text-export")
      .addEventListener("click", () => {
        const lines = document
          .getElementById("bulk-text-input")
          .value.split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
        if (!lines.length) return flashBtn("No inputs entered.");

        const s = getCurrentSettings();
        const invalids = [];
        const valid = [];

        lines.forEach((line, i) => {
          try {
            const hex = inputToHex(line, s);
            valid.push({ label: `line-${i + 1}`, hex });
          } catch {
            invalids.push(`Line ${i + 1}: "${line}"`);
          }
        });

        const doExportZip = async () => {
          const JSZip = await getJSZip();
          const zip = new JSZip();
          const fmt = settings.format === "svg" ? "png" : settings.format;
          const ext = settings.format === "jpeg" ? "jpeg" : fmt;
          for (const item of valid) {
            try {
              const svgStr = svgStringForHex(item.hex, s);
              const blob = await rasterizeBlob(svgStr, fmt);
              zip.file(`${item.label}.${ext}`, blob);
            } catch {
              /* skip render errors silently */
            }
          }
          const blob = await zip.generateAsync({ type: "blob" });
          triggerDownload(blob, "bulk-export.zip");
          overlay.classList.remove("open");
        };

        if (invalids.length) showWarn(invalids, doExportZip);
        else doExportZip();
      });

    // ── XLSX EXPORT ───────────────────────────────────
    async function processXlsx(outputMode) {
      if (!loadedXlsxFile) return flashBtn("No file selected.");
      const [JSZip, XLSX] = await Promise.all([getJSZip(), getXLSX()]);
      const s = getCurrentSettings();
      const fmt = settings.format === "svg" ? "png" : settings.format; // svg doesn't embed well in xlsx, fallback to png
      const renderFmt = outputMode === "xlsx" && fmt === "bmp" ? "png" : fmt;
      const mimeForFmt = {
        png: "image/png",
        jpeg: "image/jpeg",
        bmp: "image/png",
      }; // bmp→png for xlsx compat
      const extForFmt = { png: "png", jpeg: "jpeg", bmp: "png" };
      const zipExtForFmt = { png: "png", jpeg: "jpeg", bmp: "bmp" };
      const imgMime = mimeForFmt[fmt] || "image/png";
      const imgExt = extForFmt[fmt] || "png";
      const zipImgExt = zipExtForFmt[fmt] || "png";
      const imgContentType =
        imgMime === "image/jpeg" ? "image/jpeg" : "image/png";
      const arrayBuf = await loadedXlsxFile.arrayBuffer();
      const wb = XLSX.read(arrayBuf, { type: "array" });

      const tasks = [];
      const invalids = [];

      wb.SheetNames.forEach((sheetName, si) => {
        const ws = wb.Sheets[sheetName];
        if (!ws || !ws["!ref"]) return;
        const range = XLSX.utils.decode_range(ws["!ref"]);
        for (let R = range.s.r; R <= range.e.r; R++) {
          for (let C = range.s.c; C <= range.e.c; C++) {
            const addr = XLSX.utils.encode_cell({ r: R, c: C });
            const cell = ws[addr];
            if (!cell || cell.v === undefined || cell.v === "") continue;
            const raw = String(cell.v).trim();
            if (!raw) continue;
            try {
              const hex = inputToHex(raw, s);
              tasks.push({
                sheetIdx: si,
                sheetName,
                cellAddr: addr,
                row: R,
                col: C,
                hex,
                valid: true,
              });
            } catch {
              invalids.push(`Sheet "${sheetName}" ${addr}: "${raw}"`);
              tasks.push({
                sheetIdx: si,
                sheetName,
                cellAddr: addr,
                row: R,
                col: C,
                hex: null,
                valid: false,
                rawVal: raw,
              });
            }
          }
        }
      });

      const doExport = async () => {
        // ── Render all images ──────────────────────────────
        // taskImgMap: taskIdx → { blob, uint8, w, h }
        const taskImgMap = new Map();
        for (let i = 0; i < tasks.length; i++) {
          const t = tasks[i];
          if (!t.valid) continue;
          try {
            const svgStr = svgStringForHex(t.hex, s);
            const blob = await rasterizeBlob(svgStr, renderFmt);
            const abuf = await blob.arrayBuffer();
            const uint8 = new Uint8Array(abuf);
            // Read dimensions from PNG/JPEG header
            let w = 400,
              h = 400;
            if (imgExt === "png") {
              const dv = new DataView(abuf);
              w = dv.getUint32(16);
              h = dv.getUint32(20);
            } else if (imgExt === "jpeg") {
              // scan for SOF0/SOF2 marker
              const dv = new DataView(abuf);
              let off = 2;
              while (off < abuf.byteLength - 8) {
                const marker = dv.getUint16(off);
                const len = dv.getUint16(off + 2);
                if (marker === 0xffc0 || marker === 0xffc2) {
                  h = dv.getUint16(off + 5);
                  w = dv.getUint16(off + 7);
                  break;
                }
                off += 2 + len;
              }
            }
            taskImgMap.set(i, { blob, uint8, w, h });
          } catch (e) {
            console.warn("render failed for task", i, e);
          }
        }

        if (outputMode === "zip") {
          const zip = new JSZip();
          for (const [i, img] of taskImgMap) {
            const t = tasks[i];
            zip.file(`${t.sheetName}-${t.cellAddr}.${zipImgExt}`, img.blob);
          }
          const blob = await zip.generateAsync({ type: "blob" });
          triggerDownload(blob, "bulk-export.zip");
          overlay.classList.remove("open");
          return;
        }

        // ── XLSX with embedded images via raw ZIP surgery ──

        // Build clean xlsx — strip valid cell values so image shows over empty cell
        const newWb = XLSX.utils.book_new();
        for (let si = 0; si < wb.SheetNames.length; si++) {
          const sheetName = wb.SheetNames[si];
          const srcWs = wb.Sheets[sheetName];
          if (!srcWs) {
            XLSX.utils.book_append_sheet(newWb, {}, sheetName);
            continue;
          }
          // shallow clone all keys
          const ws = {};
          for (const key of Object.keys(srcWs)) ws[key] = srcWs[key];
          // clear valid task cells
          tasks
            .filter((t) => t.sheetIdx === si && t.valid)
            .forEach((t) => {
              ws[t.cellAddr] = { t: "s", v: "" };
            });
          XLSX.utils.book_append_sheet(newWb, ws, sheetName);
        }
        const xlsxBytes = XLSX.write(newWb, {
          bookType: "xlsx",
          type: "array",
        });

        // Re-open as JSZip for surgery
        const xz = await JSZip.loadAsync(xlsxBytes);

        // ── Helpers ────────────────────────────────────────
        const nsR =
          "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

        function xmlEscape(s) {
          return String(s)
            .replace(/&/g, "&amp;")
            .replace(/"/g, "&quot;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");
        }

        // Read workbook.xml.rels to find actual sheet filenames
        const wbRelsRaw = await xz
          .file("xl/_rels/workbook.xml.rels")
          .async("string");
        // Extract all Relationship targets for worksheets
        const sheetTargets = {}; // sheetIndex (0-based) → e.g. "worksheets/sheet1.xml"
        const relMatches = [
          ...wbRelsRaw.matchAll(
            /<Relationship[^>]+Id="([^"]*)"[^>]+Type="([^"]*)"[^>]+Target="([^"]*)"/g,
          ),
        ];
        for (const m of relMatches) {
          const [, id, type, target] = m;
          if (type.endsWith("/worksheet")) {
            // SheetJS orders sheets rId1, rId2... matching SheetNames order
            const num = parseInt(id.replace("rId", ""), 10) - 1;
            sheetTargets[num] = target.startsWith("/xl/")
              ? target.slice(4)
              : target.startsWith("xl/")
                ? target.slice(3)
                : target;
          }
        }

        // Group tasks by sheet
        const bySheet = new Map();
        for (let i = 0; i < tasks.length; i++) {
          const t = tasks[i];
          if (!taskImgMap.has(i)) continue;
          if (!bySheet.has(t.sheetIdx)) bySheet.set(t.sheetIdx, []);
          bySheet
            .get(t.sheetIdx)
            .push({ t, imgData: taskImgMap.get(i), globalIdx: i });
        }

        // Track content-types overrides to add
        const ctOverrides = []; // { partName, contentType }
        const ctDefaults = []; // { ext, contentType }

        for (const [si, entries] of bySheet) {
          const drawingNum = si + 1;
          const drawingFile = `drawings/drawing${drawingNum}.xml`;
          const drawingPath = `xl/${drawingFile}`;
          const drawingRelsPath = `xl/drawings/_rels/drawing${drawingNum}.xml.rels`;
          const sheetFile = sheetTargets[si] || `worksheets/sheet${si + 1}.xml`;
          const sheetPath = `xl/${sheetFile}`;
          const sheetRelsPath = `xl/${sheetFile.replace("worksheets/", "worksheets/_rels/").replace(".xml", ".xml.rels")}`;

          // ── Add media files ──────────────────────────────
          const drawingRelEntries = []; // { rId, target, imgFile }
          let rIdN = 1;
          for (const { t, imgData, globalIdx } of entries) {
            const imgFile = `image_s${si}_${t.cellAddr}.${imgExt}`;
            xz.file(`xl/media/${imgFile}`, imgData.uint8);
            drawingRelEntries.push({
              rId: `rId${rIdN++}`,
              target: `../media/${imgFile}`,
              t,
              imgData,
              globalIdx,
            });
          }

          // ── drawing xml ──────────────────────────────────
          let anchors = "";
          let picId = 2;
          for (const { rId, t, imgData } of drawingRelEntries) {
            const emuW = Math.round(imgData.w * 9525);
            const emuH = Math.round(imgData.h * 9525);
            anchors +=
              `<xdr:oneCellAnchor>` +
              `<xdr:from><xdr:col>${t.col}</xdr:col><xdr:colOff>0</xdr:colOff>` +
              `<xdr:row>${t.row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
              `<xdr:ext cx="${emuW}" cy="${emuH}"/>` +
              `<xdr:pic>` +
              `<xdr:nvPicPr>` +
              `<xdr:cNvPr id="${picId++}" name="${xmlEscape("img_" + t.cellAddr)}"/>` +
              `<xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr>` +
              `</xdr:nvPicPr>` +
              `<xdr:blipFill>` +
              `<a:blip r:embed="${rId}"/>` +
              `<a:stretch><a:fillRect/></a:stretch>` +
              `</xdr:blipFill>` +
              `<xdr:spPr>` +
              `<a:xfrm><a:off x="0" y="0"/><a:ext cx="${emuW}" cy="${emuH}"/></a:xfrm>` +
              `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>` +
              `</xdr:spPr>` +
              `</xdr:pic>` +
              `<xdr:clientData/>` +
              `</xdr:oneCellAnchor>`;
          }

          const drawingXml =
            `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
            `<xdr:wsDr` +
            ` xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"` +
            ` xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"` +
            ` xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"` +
            `>${anchors}</xdr:wsDr>`;
          xz.file(drawingPath, drawingXml);

          // ── drawing rels ─────────────────────────────────
          const drawingRelsXml =
            `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
            `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
            drawingRelEntries
              .map(
                ({ rId, target }) =>
                  `<Relationship Id="${rId}"` +
                  ` Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image"` +
                  ` Target="${xmlEscape(target)}"/>`,
              )
              .join("") +
            `</Relationships>`;
          xz.file(drawingRelsPath, drawingRelsXml);

          // ── patch sheet xml ──────────────────────────────
          let sheetXml = await xz.file(sheetPath).async("string");

          // Ensure xmlns:r on worksheet element (only if not already there)
          if (!sheetXml.includes("xmlns:r=")) {
            sheetXml = sheetXml.replace(
              /(<worksheet\b)/,
              `$1 xmlns:r="${nsR}"`,
            );
          }
          // Remove any existing <drawing .../> tags to avoid duplicates
          sheetXml = sheetXml.replace(/<drawing\b[^>]*\/>/g, "");
          // Remove legacy pageMargins / pageSetup blocks to inject cleanly before </worksheet>
          // Inject <drawing> ref as last child of worksheet (must come after sheetData, after pageMargins etc.)
          const drawingTag = `<drawing r:id="rId_drw${drawingNum}"/>`;
          if (sheetXml.includes("</worksheet>")) {
            sheetXml = sheetXml.replace(
              "</worksheet>",
              `${drawingTag}</worksheet>`,
            );
          } else {
            sheetXml += drawingTag;
          }
          xz.file(sheetPath, sheetXml);

          // ── patch sheet rels ─────────────────────────────
          let sheetRelsXml;
          const sheetRelsFile = xz.file(sheetRelsPath);
          if (sheetRelsFile) {
            sheetRelsXml = await sheetRelsFile.async("string");
            // Remove any stale drawing relationships
            sheetRelsXml = sheetRelsXml.replace(
              /<Relationship[^>]*drawing[^>]*\/>/g,
              "",
            );
          } else {
            sheetRelsXml =
              `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
              `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`;
          }
          const drawingRelEntry =
            `<Relationship Id="rId_drw${drawingNum}"` +
            ` Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing"` +
            ` Target="../${drawingFile}"/>`;
          sheetRelsXml = sheetRelsXml.replace(
            "</Relationships>",
            `${drawingRelEntry}</Relationships>`,
          );
          xz.file(sheetRelsPath, sheetRelsXml);

          // Queue content type entries
          ctOverrides.push({
            partName: `/xl/${drawingFile}`,
            contentType:
              "application/vnd.openxmlformats-officedocument.drawing+xml",
          });
        }

        // ── Patch [Content_Types].xml ────────────────────────
        let ctXml = await xz.file("[Content_Types].xml").async("string");

        // Add image extension default if missing
        if (!ctXml.includes(`Extension="${imgExt}"`)) {
          ctDefaults.push({ ext: imgExt, contentType: imgContentType });
        }
        for (const { ext, contentType } of ctDefaults) {
          ctXml = ctXml.replace(
            "</Types>",
            `<Default Extension="${ext}" ContentType="${contentType}"/></Types>`,
          );
        }
        for (const { partName, contentType } of ctOverrides) {
          if (!ctXml.includes(`PartName="${partName}"`)) {
            ctXml = ctXml.replace(
              "</Types>",
              `<Override PartName="${partName}" ContentType="${contentType}"/></Types>`,
            );
          }
        }
        xz.file("[Content_Types].xml", ctXml);

        // ── Generate final xlsx blob ─────────────────────────
        const finalBlob = await xz.generateAsync({
          type: "blob",
          mimeType:
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          compression: "DEFLATE",
          compressionOptions: { level: 6 },
        });
        triggerDownload(finalBlob, "bulk-export.xlsx");
        overlay.classList.remove("open");
      };

      if (invalids.length) showWarn(invalids, doExport);
      else doExport();
    }

    document
      .getElementById("bulk-xlsx-export-zip")
      .addEventListener("click", () => processXlsx("zip"));
    document
      .getElementById("bulk-xlsx-export-xlsx")
      .addEventListener("click", () => processXlsx("xlsx"));
  })();
}
