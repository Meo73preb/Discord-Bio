import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "public");

await build({
  absWorkingDir: root,
  entryPoints: {
    app: "src/client/app.js",
    boot: "src/client/boot.js",
  },
  bundle: true,
  minify: true,
  sourcemap: false,
  legalComments: "none",
  target: "es2020",
  platform: "browser",
  format: "iife",
  charset: "utf8",
  outdir: path.join(publicDir, "scripts"),
  entryNames: "[name].min",
  logLevel: "warning",
});

await build({
  absWorkingDir: root,
  entryPoints: {
    main: "src/styles/main.css",
    "discord-card": "src/styles/discord-card.css",
  },
  bundle: true,
  minify: true,
  sourcemap: false,
  legalComments: "none",
  outdir: path.join(publicDir, "styles"),
  entryNames: "[name].min",
  logLevel: "warning",
});

console.log("Build complete: browser bundles are minified; source maps are disabled.");
