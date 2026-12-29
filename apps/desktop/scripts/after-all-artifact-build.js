const { execFileSync } = require("node:child_process");
const { hasDeveloperIdSecrets } = require("./mac-sign");
const { notarizeArtifact } = require("./notarize");

function resolveDeveloperIdIdentity() {
  if (process.env.CSC_NAME) return process.env.CSC_NAME;
  try {
    const output = execFileSync("security", ["find-identity", "-v", "-p", "codesigning"], { encoding: "utf8" });
    const match = /"(Developer ID Application:[^"]+)"/.exec(output);
    return match ? match[1] : "";
  } catch {
    return "";
  }
}

function signDmg(dmgPath) {
  if (process.platform !== "darwin") {
    console.log(`afterAllArtifactBuild: skip DMG codesign on ${process.platform}`);
    return;
  }
  const identity = resolveDeveloperIdIdentity();
  if (!identity) {
    throw new Error("afterAllArtifactBuild: Developer ID Application identity is required to sign the DMG before notarization");
  }
  console.log(`afterAllArtifactBuild: signing ${dmgPath} with ${identity}`);
  execFileSync("codesign", ["--force", "--timestamp", "--sign", identity, dmgPath], { stdio: "inherit" });
}

exports.default = async function afterAllArtifactBuild(buildResult) {
  const artifacts = buildResult?.artifactPaths || [];
  const dmgs = artifacts.filter((artifact) => String(artifact).endsWith(".dmg"));
  if (!dmgs.length) return artifacts;

  if (!hasDeveloperIdSecrets()) {
    console.log("afterAllArtifactBuild: no Developer ID secrets; leaving ad-hoc DMG artifacts un-notarized");
    return artifacts;
  }

  for (const dmg of dmgs) {
    signDmg(dmg);
    await notarizeArtifact(dmg);
  }
  return artifacts;
};
