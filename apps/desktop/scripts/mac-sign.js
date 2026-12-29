const { execFileSync, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

function hasDeveloperIdSecrets() {
  return Boolean(process.env.CSC_LINK || process.env.CSC_NAME);
}

function assertSigningSecretsConsistent() {
  const any =
    process.env.CSC_LINK ||
    process.env.CSC_KEY_PASSWORD ||
    process.env.APPLE_ID ||
    process.env.APPLE_APP_SPECIFIC_PASSWORD ||
    process.env.APPLE_TEAM_ID ||
    process.env.APPLE_API_KEY ||
    process.env.APPLE_API_KEY_ID ||
    process.env.APPLE_API_ISSUER;
  if (!any) return;
  if (!process.env.CSC_LINK || !process.env.CSC_KEY_PASSWORD) {
    throw new Error("Developer ID signing requires both CSC_LINK and CSC_KEY_PASSWORD");
  }
  const apiKey = process.env.APPLE_API_KEY && process.env.APPLE_API_KEY_ID && process.env.APPLE_API_ISSUER;
  const appleId = process.env.APPLE_ID && process.env.APPLE_APP_SPECIFIC_PASSWORD && process.env.APPLE_TEAM_ID;
  if (!apiKey && !appleId) {
    throw new Error("Notarization secrets are incomplete");
  }
}

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
}

function isMachO(file) {
  try {
    const fd = fs.openSync(file, "r");
    const buf = Buffer.alloc(4);
    fs.readSync(fd, buf, 0, 4, 0);
    fs.closeSync(fd);
    const magics = new Set([
      0xfeedface, 0xcefaedfe, 0xfeedfacf, 0xcffaedfe, 0xcafebabe, 0xbebafeca,
    ]);
    return magics.has(buf.readUInt32BE(0));
  } catch {
    return false;
  }
}

function codesign(args) {
  execFileSync("codesign", args, { stdio: "inherit" });
}

function adHocSignApp(appPath, entitlements) {
  // Ad-hoc identities have no Team ID. Enabling the hardened codesign flag here
  // turns on Library Validation, and dyld then refuses Electron Framework.framework
  // because the mapped file and the process do not share a Team ID.
  const nested = walk(appPath)
    .filter((file) => isMachO(file))
    .sort((a, b) => b.split(path.sep).length - a.split(path.sep).length || b.length - a.length);

  for (const file of nested) {
    codesign(["--force", "--sign", "-", "--timestamp=none", "--identifier", "app.stypeless.desktop", file]);
  }

  const frameworks = path.join(appPath, "Contents", "Frameworks");
  if (fs.existsSync(frameworks)) {
    for (const entry of fs.readdirSync(frameworks)) {
      const full = path.join(frameworks, entry);
      if (entry.endsWith(".app") || entry.endsWith(".framework")) {
        codesign(["--force", "--sign", "-", "--timestamp=none", "--identifier", "app.stypeless.desktop", full]);
      }
    }
  }

  const args = ["--force", "--sign", "-", "--timestamp=none", "--identifier", "app.stypeless.desktop"];
  if (entitlements && fs.existsSync(entitlements)) {
    args.push("--entitlements", entitlements);
  }
  args.push(appPath);
  codesign(args);
}

function codesignOutput(args) {
  const result = spawnSync("codesign", args, { encoding: "utf8" });
  const output = `${result.stdout || ""}${result.stderr || ""}`;
  if (result.status !== 0) {
    const error = new Error(output.trim() || `codesign ${args.join(" ")} failed`);
    error.details = output;
    throw error;
  }
  return output;
}

function inspectSignature(appPath) {
  const verify = codesignOutput(["--verify", "--deep", "--strict", "--verbose=2", appPath]);
  const details = codesignOutput(["-dv", "--verbose=4", appPath]);
  return { verify, details };
}

function assertHealthySignature(details) {
  const text = String(details);
  const problems = [];
  if (/Sealed Resources=none/.test(text)) problems.push("Sealed Resources=none");
  if (/Info\.plist=not bound/.test(text)) problems.push("Info.plist=not bound");
  if (/linker-signed/.test(text)) problems.push("linker-signed leftover Electron signature");
  if (/Identifier=Electron\b/.test(text)) problems.push("Identifier=Electron");
  if (problems.length) {
    const error = new Error(`macOS signature is incomplete: ${problems.join(", ")}`);
    error.details = text;
    throw error;
  }
}

function isAdHocSignature(details) {
  const text = String(details);
  return /Signature=adhoc/.test(text) && /TeamIdentifier=not set/.test(text);
}

function hasHardenedRuntimeFlag(details) {
  return /flags=.*\bruntime\b/.test(String(details));
}

function disablesLibraryValidation(entitlements) {
  return String(entitlements || "").includes("com.apple.security.cs.disable-library-validation");
}

function assertAdHocRuntimeSafe(details, entitlements = "") {
  if (!isAdHocSignature(details)) return;
  if (hasHardenedRuntimeFlag(details) && !disablesLibraryValidation(entitlements)) {
    const error = new Error(
      "ad-hoc signature has Hardened Runtime without com.apple.security.cs.disable-library-validation; dyld will reject Electron Framework.framework because Team IDs do not match",
    );
    error.details = String(details);
    throw error;
  }
}

module.exports = {
  hasDeveloperIdSecrets,
  assertSigningSecretsConsistent,
  adHocSignApp,
  inspectSignature,
  assertHealthySignature,
  isAdHocSignature,
  hasHardenedRuntimeFlag,
  assertAdHocRuntimeSafe,
};
