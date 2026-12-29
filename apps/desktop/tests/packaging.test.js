const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, existsSync } = require("node:fs");
const { resolve } = require("node:path");
const { assertHealthySignature } = require("../scripts/mac-sign");

const root = resolve(__dirname, "..");

describe("desktop packaging assets", () => {
  it("ships Stypeless icons instead of the default Electron icon", () => {
    for (const file of ["build/icon.icns", "build/icon.ico", "build/icon.png"]) {
      assert.equal(existsSync(resolve(root, file)), true, file);
    }
    const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
    assert.equal(pkg.build.mac.icon, "build/icon.icns");
    assert.equal(pkg.version, "0.2.0");
    assert.match(pkg.scripts.prepack, /packages\/core/);
    assert.match(readFileSync(resolve(root, "src/main.js"), "utf8"), /ELECTRON_RUN_AS_NODE/);
    const verify = readFileSync(resolve(root, "scripts/verify-mac-signature.sh"), "utf8");
    assert.match(verify, /Contents\/_CodeSignature\/CodeResources/);
    assert.doesNotMatch(verify, /stapler validate "\$TARGET" \|\| true/);
  });

  it("rejects the broken linker-signed Electron signature from v0.1.1", () => {
    assert.throws(
      () =>
        assertHealthySignature(`
Identifier=Electron
flags=0x20002(adhoc,linker-signed)
Info.plist=not bound
Sealed Resources=none
`),
      /incomplete/,
    );
  });

  it("accepts a sealed ad-hoc or Developer ID signature", () => {
    assert.doesNotThrow(() =>
      assertHealthySignature(`
Identifier=app.stypeless.desktop
Info.plist entries=18
Sealed Resources version=2 rules=13 files=8
`),
    );
  });
});
