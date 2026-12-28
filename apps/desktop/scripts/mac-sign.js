const { execFileSync } = require("node:child_process");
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
        codesign(["--force", "--sign", "-", "--timestamp=none", "--options", "runtime", "--identifier", "app.stypeless.desktop", full]);
      }
    }
  }

  const args = ["--force", "--sign", "-", "--timestamp=none", "--options", "runtime", "--identifier", "app.stypeless.desktop"];
  if (entitlements && fs.existsSync(entitlements)) {
    args.push("--entitlements", entitlements);
  }
  args.push(appPath);
  codesign(args);
}

function inspectSignature(appPath) {
  const verify = execFileSync("codesign", ["--verify", "--deep", "--strict", "--verbose=2", appPath], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const details = execFileSync("codesign", ["-dv", "--verbose=4", appPath], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return { verify, details: `${details}` };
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

module.exports = {
  hasDeveloperIdSecrets,
  assertSigningSecretsConsistent,
  adHocSignApp,
  inspectSignature,
  assertHealthySignature,
};
