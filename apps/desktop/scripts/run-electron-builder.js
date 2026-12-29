const { spawnSync } = require("node:child_process");
const { hasDeveloperIdSecrets } = require("./mac-sign");

const builderCli = require.resolve("electron-builder/cli.js");
const args = process.argv.slice(2);

if (hasDeveloperIdSecrets()) {
  console.log("electron-builder: Developer ID secrets present; Hardened Runtime stays enabled");
} else {
  if (!args.some((arg) => String(arg).startsWith("--config.mac.hardenedRuntime"))) {
    args.push("--config.mac.hardenedRuntime=false");
  }
  if (process.env.CSC_IDENTITY_AUTO_DISCOVERY == null) {
    process.env.CSC_IDENTITY_AUTO_DISCOVERY = "false";
  }
  console.log(
    "electron-builder: ad-hoc macOS build; Hardened Runtime disabled because no Developer ID Team ID is configured",
  );
}

const result = spawnSync(process.execPath, [builderCli, ...args], {
  stdio: "inherit",
  env: process.env,
});
process.exit(result.status === null ? 1 : result.status);
