import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const desktop = resolve(here, "..");
const source = resolve(desktop, "native/macos/stypeless-mac-helper.swift");
const dist = resolve(desktop, "native/macos/dist");
const binary = resolve(dist, "stypeless-mac-helper");
const marker = resolve(dist, "UNAVAILABLE");

mkdirSync(dist, { recursive: true });

if (process.platform !== "darwin") {
  writeFileSync(marker, "macOS helper is compiled only on darwin hosts.\n");
  console.log("build-mac-helper: skip compile on", process.platform);
  process.exit(0);
}

if (!existsSync(source)) {
  console.error("build-mac-helper: missing", source);
  process.exit(1);
}

const swiftc = spawnSync("swiftc", ["-O", "-o", binary, source, "-framework", "AppKit", "-framework", "ApplicationServices", "-framework", "Carbon"], {
  stdio: "inherit",
});

if (swiftc.status !== 0) {
  console.error("build-mac-helper: swiftc failed");
  process.exit(swiftc.status === null ? 1 : swiftc.status);
}

chmodSync(binary, 0o755);
console.log("build-mac-helper: wrote", binary);

if (process.argv.includes("--smoke")) {
  const smoke = spawnSync(binary, ["ping"], { encoding: "utf8" });
  if (smoke.status !== 0 || !String(smoke.stdout || "").includes("\"ok\":true")) {
    console.error(smoke.stdout || "");
    console.error(smoke.stderr || "");
    console.error("build-mac-helper: ping smoke failed");
    process.exit(1);
  }
  console.log("build-mac-helper: ping smoke ok");
}
