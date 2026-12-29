const path = require("node:path");
const { inspectSignature, assertHealthySignature, assertAdHocRuntimeSafe, hasDeveloperIdSecrets } = require("./mac-sign");
const { resolveAppleApiKeyPath } = require("./apple-api-key");

function appleApiKeyReady() {
  return Boolean(
    process.env.APPLE_API_KEY && process.env.APPLE_API_KEY_ID && process.env.APPLE_API_ISSUER,
  );
}

function appleIdReady() {
  return Boolean(
    process.env.APPLE_ID && process.env.APPLE_APP_SPECIFIC_PASSWORD && process.env.APPLE_TEAM_ID,
  );
}

function notarizeOptions(appPath) {
  const options = {
    appBundleId: "app.stypeless.desktop",
    appPath,
  };
  let cleanup = () => undefined;
  if (appleApiKeyReady()) {
    const resolved = resolveAppleApiKeyPath(process.env.APPLE_API_KEY);
    cleanup = resolved.cleanup;
    options.appleApiKey = resolved.keyPath;
    options.appleApiKeyId = process.env.APPLE_API_KEY_ID;
    options.appleApiIssuer = process.env.APPLE_API_ISSUER;
  } else {
    options.appleId = process.env.APPLE_ID;
    options.appleIdPassword = process.env.APPLE_APP_SPECIFIC_PASSWORD;
    options.teamId = process.env.APPLE_TEAM_ID;
  }
  return { options, cleanup };
}

async function notarizeArtifact(appPath) {
  if (!appleApiKeyReady() && !appleIdReady()) {
    throw new Error(
      "Developer ID signing is configured but notarization secrets are missing. Set APPLE_ID + APPLE_APP_SPECIFIC_PASSWORD + APPLE_TEAM_ID, or APPLE_API_KEY + APPLE_API_KEY_ID + APPLE_API_ISSUER.",
    );
  }

  let notarize;
  try {
    ({ notarize } = require("@electron/notarize"));
  } catch {
    throw new Error("notarize: @electron/notarize is required when Apple signing secrets are present");
  }

  const { options, cleanup } = notarizeOptions(appPath);
  try {
    console.log(`notarize: submitting ${appPath} with notarytool`);
    await notarize(options);
    console.log(`notarize: stapling complete for ${appPath}`);
  } finally {
    cleanup();
  }
}

async function notarizeMaybe(context) {
  const { electronPlatformName, appOutDir } = context;
  if (electronPlatformName !== "darwin") return;

  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(appOutDir, `${appName}.app`);

  if (process.platform === "darwin") {
    try {
      const { details } = inspectSignature(appPath);
      assertHealthySignature(details);
      assertAdHocRuntimeSafe(details);
      console.log("notarize: codesign --verify prerequisites look healthy");
    } catch (error) {
      if (!hasDeveloperIdSecrets()) {
        console.warn(`notarize: signature inspect skipped or incomplete: ${error.message}`);
      } else {
        throw error;
      }
    }
  }

  if (!hasDeveloperIdSecrets()) {
    console.log("notarize: no Developer ID secrets; left a sealed ad-hoc signature for local/CI builds");
    return;
  }

  await notarizeArtifact(appPath);
}

exports.default = notarizeMaybe;
exports.notarizeArtifact = notarizeArtifact;
exports.appleApiKeyReady = appleApiKeyReady;
exports.appleIdReady = appleIdReady;
