const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, existsSync } = require("node:fs");
const { resolve } = require("node:path");
const { assertHealthySignature, assertAdHocRuntimeSafe } = require("../scripts/mac-sign");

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
    assert.match(pkg.scripts.prepack, /build-mac-helper/);
    assert.match(JSON.stringify(pkg.build.extraResources), /native\/macos\/dist/);
    assert.match(readFileSync(resolve(root, "src/main.js"), "utf8"), /ELECTRON_RUN_AS_NODE/);
    const verify = readFileSync(resolve(root, "scripts/verify-mac-signature.sh"), "utf8");
    assert.match(verify, /Contents\/_CodeSignature\/CodeResources/);
    assert.doesNotMatch(verify, /stapler validate "\$TARGET" \|\| true/);
    assert.match(verify, /flags=\.\*runtime/);
    assert.match(verify, /disable-library-validation/);
    assert.match(verify, /ELECTRON_RUN_AS_NODE=1/);
    const macSign = readFileSync(resolve(root, "scripts/mac-sign.js"), "utf8");
    const adHoc = macSign.slice(macSign.indexOf("function adHocSignApp"), macSign.indexOf("function inspectSignature"));
    assert.doesNotMatch(adHoc, /"--options"/);
    assert.doesNotMatch(adHoc, /"runtime"/);
    assert.equal(pkg.build.mac.hardenedRuntime, true);
    assert.equal(pkg.build.dmg.sign, true);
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

  it("rejects ad-hoc Hardened Runtime without disable-library-validation", () => {
    assert.throws(
      () =>
        assertAdHocRuntimeSafe(`
Identifier=app.stypeless.desktop
Signature=adhoc
TeamIdentifier=not set
flags=0x10002(adhoc,runtime)
`),
      /Hardened Runtime/,
    );
  });

  it("allows ad-hoc Hardened Runtime only when library validation is disabled", () => {
    assert.doesNotThrow(() =>
      assertAdHocRuntimeSafe(
        `
Identifier=app.stypeless.desktop
Signature=adhoc
TeamIdentifier=not set
flags=0x10002(adhoc,runtime)
`,
        "<key>com.apple.security.cs.disable-library-validation</key><true/>",
      ),
    );
  });

  it("accepts a sealed ad-hoc signature without Hardened Runtime", () => {
    assert.doesNotThrow(() =>
      assertAdHocRuntimeSafe(`
Identifier=app.stypeless.desktop
Signature=adhoc
TeamIdentifier=not set
flags=0x2(adhoc)
`),
    );
  });

  it("keeps Hardened Runtime for Developer ID signatures", () => {
    assert.doesNotThrow(() =>
      assertAdHocRuntimeSafe(`
Identifier=app.stypeless.desktop
Signature size=9000
TeamIdentifier=ABCDE12345
flags=0x10000(runtime)
`),
    );
  });
});
