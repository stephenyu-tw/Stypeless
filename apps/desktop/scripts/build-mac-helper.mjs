import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const desktop = resolve(here, "..");
const source = resolve(desktop, "native/macos/stypeless-mac-helper.swift");
const dist = resolve(desktop, "native/macos/dist");
const binary = resolve(dist, "stypeless-mac-helper");
const marker = resolve(dist, "UNAVAILABLE");
const frameworks = ["-framework", "AppKit", "-framework", "ApplicationServices", "-framework", "Carbon"];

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

function requestedArch() {
  const flag = process.argv.find((arg) => arg.startsWith("--arch="));
  if (flag) return flag.slice("--arch=".length);
  if (process.env.STYLELESS_HELPER_ARCH) return process.env.STYLELESS_HELPER_ARCH;
  return "universal";
}

function compileSlice(arch) {
  const target = `${arch}-apple-macos11.0`;
  const outfile = resolve(dist, `stypeless-mac-helper-${arch}`);
  const swiftc = spawnSync("swiftc", ["-O", "-target", target, "-o", outfile, source, ...frameworks], {
    stdio: "inherit",
  });
  if (swiftc.status !== 0) {
    console.error("build-mac-helper: swiftc failed for", target);
    process.exit(swiftc.status === null ? 1 : swiftc.status);
  }
  return outfile;
}

const arch = requestedArch();
if (arch === "universal") {
  const arm = compileSlice("arm64");
  const intel = compileSlice("x86_64");
  const lipo = spawnSync("lipo", ["-create", "-output", binary, arm, intel], { stdio: "inherit" });
  if (lipo.status !== 0) {
    console.error("build-mac-helper: lipo failed");
    process.exit(lipo.status === null ? 1 : lipo.status);
  }
  rmSync(arm, { force: true });
  rmSync(intel, { force: true });
} else if (arch === "arm64" || arch === "x86_64" || arch === "x64") {
  const slice = compileSlice(arch === "x64" ? "x86_64" : arch);
  spawnSync("cp", [slice, binary], { stdio: "inherit" });
  rmSync(slice, { force: true });
} else {
  console.error("build-mac-helper: unsupported arch", arch);
  process.exit(1);
}

chmodSync(binary, 0o755);
console.log("build-mac-helper: wrote", binary);

if (process.argv.includes("--smoke") || process.argv.includes("--verify")) {
  const archs = spawnSync("lipo", ["-archs", binary], { encoding: "utf8" });
  const fileOut = spawnSync("file", [binary], { encoding: "utf8" });
  const archText = String(archs.stdout || "");
  console.log("build-mac-helper: lipo -archs", archText.trim());
  console.log("build-mac-helper: file", String(fileOut.stdout || "").trim());
  if (arch === "universal" && (!archText.includes("arm64") || !archText.includes("x86_64"))) {
    console.error("build-mac-helper: expected a universal arm64+x86_64 binary");
    process.exit(1);
  }
  const smoke = spawnSync(binary, ["ping"], { encoding: "utf8" });
  if (smoke.status !== 0 || !String(smoke.stdout || "").includes("\"ok\":true")) {
    console.error(smoke.stdout || "");
    console.error(smoke.stderr || "");
    console.error("build-mac-helper: ping smoke failed");
    process.exit(1);
  }
  console.log("build-mac-helper: ping smoke ok");
}
