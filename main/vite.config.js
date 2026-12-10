import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { defineConfig } from "vite";

function fingerprintLegacyViewer() {
  let directory;
  const assets = new Map();
  return {
    name: "fingerprint-legacy-viewer",
    apply: "build",
    configResolved(config) {
      directory = join(config.publicDir, "fto-viewer");
    },
    buildStart() {
      for (const name of readdirSync(directory).filter((name) => name.endsWith(".js"))) {
        const source = readFileSync(join(directory, name));
        const hash = createHash("sha256").update(source).digest("hex").slice(0, 12);
        const fileName = `assets/${name.slice(0, -3)}-${hash}.js`;
        assets.set(name, fileName);
        this.emitFile({ type: "asset", fileName, source });
      }
    },
    // Keep the original classic script order and globals, with URLs that
    // change when their contents change so a new app cannot load stale code.
    transformIndexHtml: {
      order: "post",
      handler(html) {
        return html.replace(/src="(?:\.\/|\/)fto-viewer\/([^"/]+)"/g, (tag, name) =>
          assets.has(name) ? `src="./${assets.get(name)}"` : tag,
        );
      },
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [fingerprintLegacyViewer()],
  build: { rollupOptions: { output: { manualChunks: { three: ["three"] } } } },
});
