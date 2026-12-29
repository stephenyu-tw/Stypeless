const path = require("node:path");
const {
  adHocSignApp,
  hasDeveloperIdSecrets,
  assertSigningSecretsConsistent,
  inspectSignature,
  assertHealthySignature,
  assertAdHocRuntimeSafe,
} = require("./mac-sign");

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== "darwin") return;
  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${appName}.app`);
  assertSigningSecretsConsistent();
  if (hasDeveloperIdSecrets()) {
    console.log("afterPack: Developer ID secrets present; electron-builder will sign nested code");
    return;
  }
  if (process.platform !== "darwin") {
    console.log("afterPack: skip ad-hoc codesign because this host is not macOS");
    return;
  }
  const entitlements = path.join(__dirname, "..", "entitlements.mac.plist");
  console.log(
    `afterPack: ad-hoc signing ${appPath} without Hardened Runtime so Info.plist and sealed resources are bound`,
  );
  adHocSignApp(appPath, entitlements);
  const { details } = inspectSignature(appPath);
  assertHealthySignature(details);
  assertAdHocRuntimeSafe(details);
};
