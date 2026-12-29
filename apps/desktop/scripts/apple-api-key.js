const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function resolveAppleApiKeyPath(value = process.env.APPLE_API_KEY) {
  if (!value) return { keyPath: "", cleanup: () => undefined };
  if (fs.existsSync(value) && fs.statSync(value).isFile()) {
    return { keyPath: value, cleanup: () => undefined };
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stypeless-apple-api-"));
  const keyPath = path.join(dir, "AuthKey.p8");
  fs.writeFileSync(keyPath, value, { mode: 0o600 });
  return {
    keyPath,
    cleanup: () => {
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

module.exports = { resolveAppleApiKeyPath };
