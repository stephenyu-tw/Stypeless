import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(root, "../..");
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const rootPkg = JSON.parse(readFileSync(resolve(repo, "package.json"), "utf8"));
const build = pkg.build ?? {};
const errors = [];

if (pkg.name !== "@stypeless/desktop") errors.push("desktop package name must be @stypeless/desktop");
if (pkg.version !== rootPkg.version) errors.push("desktop version must match the root package.json version");
if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(pkg.version)) {
  errors.push("desktop version must be strict SemVer X.Y.Z");
}
if (build.appId !== "app.stypeless.desktop") errors.push("appId must be app.stypeless.desktop");
if (build.productName !== "Stypeless") errors.push("productName must be Stypeless");
if (build.afterPack !== "scripts/after-pack.js") errors.push("afterPack must seal ad-hoc macOS signatures");
if (!pkg.scripts?.pack?.includes("run-electron-builder") || !pkg.scripts?.dist?.includes("run-electron-builder")) {
  errors.push("desktop pack/dist must run electron-builder through scripts/run-electron-builder.js");
}
if (!pkg.scripts?.prepack?.includes("packages/core") || !pkg.scripts?.predist?.includes("packages/core")) {
  errors.push("desktop pack/dist must build packages/core first");
}
if (!pkg.scripts?.prepack?.includes("bundle-core") || !pkg.scripts?.predist?.includes("bundle-core")) {
  errors.push("desktop pack/dist must bundle a self-contained core with opencc-js");
}
if (!JSON.stringify(build.extraResources ?? []).includes("packages/core/dist")) {
  errors.push("extraResources must copy packages/core/dist for offline desktop fallback");
}
if (!JSON.stringify(build.extraResources ?? []).includes("native/macos/dist")) {
  errors.push("extraResources must copy the macOS native helper dist directory");
}
if (!pkg.scripts?.prepack?.includes("build-mac-helper") || !pkg.scripts?.predist?.includes("build-mac-helper")) {
  errors.push("desktop pack/dist must compile the macOS helper when possible");
}
if (build.afterSign !== "scripts/notarize.js") errors.push("afterSign must run the notarize hook");
if (build.afterAllArtifactBuild !== "scripts/after-all-artifact-build.js") {
  errors.push("afterAllArtifactBuild must notarize and staple the DMG");
}
if (build.mac?.notarize !== false) errors.push("mac.notarize must be false so afterSign is the only notarization path");
if (build.directories?.buildResources !== "build") errors.push("buildResources must point at apps/desktop/build");

const pinnedElectron = pkg.devDependencies?.electron ?? "";
if (!/^\d+\.\d+\.\d+$/.test(pinnedElectron)) {
  errors.push("electron must be pinned to an exact version (no ^ or ~ range)");
}
if (build.electronVersion !== pinnedElectron) {
  errors.push("build.electronVersion must match the pinned electron dependency");
}
if (!pkg.devDependencies?.["@electron/notarize"]) {
  errors.push("@electron/notarize must be installed for notarytool stapling");
}

const macTargets = build.mac?.target ?? [];
const macNames = macTargets.map((item) => (typeof item === "string" ? item : item.target));
if (!macNames.includes("dmg") || !macNames.includes("zip")) errors.push("mac targets must include dmg and zip");
const macArch = macTargets.flatMap((item) => (typeof item === "string" ? [] : item.arch ?? []));
if (!macArch.includes("arm64") || !macArch.includes("x64")) errors.push("mac builds must include arm64 and x64");
if (!build.mac?.hardenedRuntime) errors.push("mac hardenedRuntime must be enabled for Developer ID builds");
if (build.mac?.entitlements !== "entitlements.mac.plist") errors.push("mac entitlements plist is required");
if (build.mac?.icon !== "build/icon.icns") errors.push("mac icon must be build/icon.icns");
if (build.win?.icon !== "build/icon.ico") errors.push("win icon must be build/icon.ico");
if (build.dmg?.artifactName !== "Stypeless-${version}-${arch}.${ext}") {
  errors.push("dmg artifactName must be Stypeless-${version}-${arch}.${ext}");
}
if (build.dmg?.sign !== true) {
  errors.push("dmg.sign must be true so Developer ID builds sign the disk image before notarization");
}

for (const icon of ["build/icon.icns", "build/icon.ico", "build/icon.png"]) {
  if (!existsSync(resolve(root, icon))) errors.push(`missing app icon ${icon}`);
}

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
if (entitlements.includes("com.apple.security.cs.disable-library-validation")) {
  errors.push("production entitlements must not disable library validation");
}

const macSign = readFileSync(resolve(root, "scripts/mac-sign.js"), "utf8");
const adHocStart = macSign.indexOf("function adHocSignApp");
const adHocEnd = macSign.indexOf("function inspectSignature");
const adHocSource = adHocStart >= 0 && adHocEnd > adHocStart ? macSign.slice(adHocStart, adHocEnd) : "";
if (!adHocSource) {
  errors.push("mac-sign.js must define adHocSignApp");
} else if (/"--options"/.test(adHocSource) || /"--runtime"/.test(adHocSource) || /'runtime'/.test(adHocSource)) {
  errors.push("ad-hoc signing must not pass --options runtime; Hardened Runtime requires a Developer ID Team ID");
}

const builderWrapper = readFileSync(resolve(root, "scripts/run-electron-builder.js"), "utf8");
if (!builderWrapper.includes("hardenedRuntime=false") || !builderWrapper.includes("hasDeveloperIdSecrets")) {
  errors.push("run-electron-builder.js must disable Hardened Runtime when Developer ID secrets are absent");
}

const verifyMac = readFileSync(resolve(root, "scripts/verify-mac-signature.sh"), "utf8");
if (!verifyMac.includes("disable-library-validation") || !verifyMac.includes("flags=.*runtime")) {
  errors.push("verify-mac-signature.sh must fail ad-hoc Hardened Runtime without disable-library-validation");
}
if (!verifyMac.includes("ELECTRON_RUN_AS_NODE=1") || !verifyMac.includes("console.log('ok')")) {
  errors.push("verify-mac-signature.sh must smoke-launch the packaged binary under ELECTRON_RUN_AS_NODE");
}
if (!entitlements.includes("com.apple.security.automation.apple-events")) {
  errors.push("entitlements must allow Apple Events for paste-back");
}
if (!build.mac?.extendInfo?.NSMicrophoneUsageDescription) {
  errors.push("NSMicrophoneUsageDescription is required");
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("desktop packaging config ok");
