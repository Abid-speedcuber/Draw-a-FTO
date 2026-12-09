# Draw-a-FTO

An FTO image editor built from Draw-a-Squan's interface, FTO-simulator's exact lattice geometry and view controls, and FTO-alg-finder's input notation. The previous project is preserved unchanged in `../doodling`.

```sh
npm install
npm run dev
npm run build
```

Choose **Default** for 1×1 through 6×6 FTOs, or **Last layer** for the original 3×3 diagram from doodling. The 1×1 is an octahedron with bordered faces. Default uses the simulator's factory colors, sticker geometry, camera hold, and optional inspection backstickers. Last layer centers the diagram and provides top opacity, top position, and back fold. Both designs can project copies of hidden stickers while the original stickers stay in place.

**Setup Move / alg** uses the alg finder's copied `rotation.ts`: face moves, primes (`'`, `’`, `i`, `2`), lowercase and `w` wide aliases, `Rs/Us/Fs/Ls`, legacy `M/E/S/N`, and persistent absolute `{U,F}` input holds. Input automatically updates the image from solved as you type; changing between Setup and Alg also updates immediately. Invalid or incomplete input leaves the last valid image intact. Numbered layers are available on larger sizes.

**Classical** edits the eight face colors with Pickr. **Custom** enables the migrated fill toolbar: arbitrary sticker colors and alpha, pick color, unfill, six recent colors and their number shortcuts, undo/redo, reset paint, and mute. Switching to Classical hides custom paint; switching back restores it. Settings, view, and sticker colors persist locally and are included in share links.

Drag to orbit, or hold a mouse button and scroll to roll. Use Padding to adjust image framing. Middle-button dragging zooms; two-finger pinch zooms. Both renderers use the simulator's ViewControls. Rotation sliders support viewer-relative and puzzle-relative axes.

Download SVG, PNG, JPEG, or BMP; copy a PNG to the clipboard. Ctrl+S downloads and Ctrl+C copies outside text fields. Shift+right-click opens the export menu. The floating export button switches between download and clipboard. Image size and padding affect both the preview and exports. Editing padding displays a temporary outline of the export canvas, including when its background is transparent. Front and back stickers have independent sticker:border ratios; backstickers also have size, position, opacity, and border color controls. Both designs export vector paths and polygons projected from the Three.js scene. PNG, JPEG, and BMP exports rasterize that SVG at the selected image size.

Bulk export accepts one algorithm per line or an XLS/XLSX workbook. Text exports a ZIP; workbook input exports either a ZIP or an XLSX with images embedded at the input cells. Invalid inputs are shown before continuing. Bulk images use the chosen design, hold, camera, colors, and display settings, starting each algorithm from solved. Bulk SVG selections are rasterized to PNG, matching Draw-a-Squan's bulk behavior.

Share links reopen the editor with its current state. They are editor links, not hosted image API endpoints or Google Sheets IMAGE URLs; no server or hosting credentials are configured in this project.

## Checks

```sh
npm test
npm run test:browser
npm run build
```

Browser tests start their own local Vite server and use Chrome (`CHROME_PATH` overrides the default `/usr/bin/google-chrome`). Unit tests require Node 24 for native TypeScript stripping.

## Sources and licensing

- `public/css`, fonts, icons, Pickr, interface/dialog markup, BMP encoding, and the bulk XLSX embedding workflow: `~/Documents/GitHub/Squango-projects/draw-a-squan`.
- `src/simulator`: `../project-ftoers/FTO-simulator`, including exact moves, body/sticker geometry, orbit/zoom/roll, orientation, and inspection projection. Local changes add size 1, custom ink materials, and extended projection palettes.
- `src/rotation.ts`: copied unchanged from `../project-ftoers/FTO-alg-finder/main/src/rotation.ts`.
- `public/fto-viewer`: copied from the preserved doodling project, with adapters for Pickr custom ink, vector export, simulator view controls, and persisted state.
- Pickr, Three.js, SheetJS, JSZip, and the bundled fonts retain their upstream notices. JSZip and SheetJS are loaded locally only when bulk export needs them.

The project is GPL-3.0-only because it incorporates FTO-simulator. See `LICENSE`, `SIMULATOR-NOTICE.md`, and `THIRD_PARTY.md`.
