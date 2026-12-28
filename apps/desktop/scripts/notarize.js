exports.default = async function notarizeMaybe(context) {
  const { electronPlatformName, appOutDir } = context;
  if (electronPlatformName !== "darwin") return;
  const appleId = process.env.APPLE_ID;
  const appleIdPassword = process.env.APPLE_APP_SPECIFIC_PASSWORD;
  const teamId = process.env.APPLE_TEAM_ID;
  if (!appleId || !appleIdPassword || !teamId) {
    console.log("notarize: Apple signing secrets absent; leaving ad-hoc/unsigned build");
    return;
  }
  let notarize;
  try {
    ({ notarize } = require("@electron/notarize"));
  } catch {
    console.log("notarize: @electron/notarize is not installed; skipping");
    return;
  }
  const appName = context.packager.appInfo.productFilename;
  await notarize({
    appBundleId: "app.stypeless.desktop",
    appPath: `${appOutDir}/${appName}.app`,
    appleId,
    appleIdPassword,
    teamId,
  });
};
