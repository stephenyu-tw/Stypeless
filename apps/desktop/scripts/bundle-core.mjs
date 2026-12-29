import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const esbuild = require("esbuild");
const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");
const entry = resolve(repo, "packages/core/src/index.ts");
const outfile = resolve(repo, "packages/core/dist/bundle.mjs");
const alias = resolve(repo, "packages/core/dist/index.mjs");

if (!existsSync(entry)) {
  throw new Error(`bundle-core: missing ${entry}`);
}

mkdirSync(dirname(outfile), { recursive: true });

await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile,
  legalComments: "none",
  logLevel: "info",
  banner: {
    js: "import { createRequire as __stypelessCreateRequire } from 'node:module'; const require = __stypelessCreateRequire(import.meta.url);",
  },
});

copyFileSync(outfile, alias);
console.log(`bundle-core: wrote self-contained ${outfile}`);
