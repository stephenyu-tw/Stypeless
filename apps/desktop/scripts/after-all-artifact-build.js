const { execFileSync } = require("node:child_process");
const { hasDeveloperIdSecrets } = require("./mac-sign");
const { notarizeArtifact } = require("./notarize");

function verifySignedDmg(dmgPath) {
  if (process.platform !== "darwin") {
    console.log(`afterAllArtifactBuild: skip DMG codesign verify on ${process.platform}`);
    return;
  }
  console.log(`afterAllArtifactBuild: verifying existing signature on ${dmgPath}`);
  execFileSync("codesign", ["--verify", "--strict", dmgPath], { stdio: "inherit" });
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
    verifySignedDmg(dmg);
    await notarizeArtifact(dmg);
  }
  return artifacts;
};
