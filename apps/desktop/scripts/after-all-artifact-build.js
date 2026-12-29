const { hasDeveloperIdSecrets } = require("./mac-sign");
const { notarizeArtifact } = require("./notarize");

exports.default = async function afterAllArtifactBuild(buildResult) {
  const artifacts = buildResult?.artifactPaths || [];
  const dmgs = artifacts.filter((artifact) => String(artifact).endsWith(".dmg"));
  if (!dmgs.length) return artifacts;

  if (!hasDeveloperIdSecrets()) {
    console.log("afterAllArtifactBuild: no Developer ID secrets; leaving ad-hoc DMG artifacts un-notarized");
    return artifacts;
  }

  for (const dmg of dmgs) {
    await notarizeArtifact(dmg);
  }
  return artifacts;
};
