import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, "..");
const source = resolve(webRoot, "../../packages/core");
const target = resolve(webRoot, "vendor/core");

if (!existsSync(source)) {
  console.log("sync-core: workspace core not found, using vendored copy");
  process.exit(0);
}

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
for (const entry of ["package.json", "tsconfig.json", "src"]) {
  cpSync(resolve(source, entry), resolve(target, entry), { recursive: true });
}
console.log("sync-core: copied packages/core into apps/web/vendor/core");
