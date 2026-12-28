import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const build = pkg.build ?? {};
const errors = [];

if (pkg.name !== "@stypeless/desktop") errors.push("desktop package name must be @stypeless/desktop");
if (build.appId !== "app.stypeless.desktop") errors.push("appId must be app.stypeless.desktop");
if (build.productName !== "Stypeless") errors.push("productName must be Stypeless");

const pinnedElectron = pkg.devDependencies?.electron ?? "";
if (!/^\d+\.\d+\.\d+$/.test(pinnedElectron)) {
  errors.push("electron must be pinned to an exact version (no ^ or ~ range)");
}
if (build.electronVersion !== pinnedElectron) {
  errors.push("build.electronVersion must match the pinned electron dependency");
}

const macTargets = build.mac?.target ?? [];
const macNames = macTargets.map((item) => (typeof item === "string" ? item : item.target));
if (!macNames.includes("dmg") || !macNames.includes("zip")) errors.push("mac targets must include dmg and zip");
const macArch = macTargets.flatMap((item) => (typeof item === "string" ? [] : item.arch ?? []));
if (!macArch.includes("arm64") || !macArch.includes("x64")) errors.push("mac builds must include arm64 and x64");
if (!build.mac?.hardenedRuntime) errors.push("mac hardenedRuntime must be enabled");
if (build.mac?.entitlements !== "entitlements.mac.plist") errors.push("mac entitlements plist is required");

const winTargets = build.win?.target ?? [];
const winNames = winTargets.map((item) => (typeof item === "string" ? item : item.target));
if (!winNames.includes("nsis") || !winNames.includes("portable")) errors.push("win targets must include nsis and portable");
if (!build.nsis?.artifactName || !build.portable?.artifactName) {
  errors.push("nsis and portable artifactName values must be distinct");
} else if (build.nsis.artifactName === build.portable.artifactName) {
  errors.push("nsis and portable artifactName values must be distinct");
}

const entitlements = readFileSync(resolve(root, "entitlements.mac.plist"), "utf8");
if (!entitlements.includes("com.apple.security.device.audio-input")) {
  errors.push("entitlements must allow microphone access");
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("desktop packaging config ok");
