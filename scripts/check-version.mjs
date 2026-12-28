#!/usr/bin/env node
/**
 * Enforce SemVer consistency across the monorepo, Helm charts, installer
 * artifact names, and (when present) the git tag `vX.Y.Z`.
 *
 * Usage:
 *   node scripts/check-version.mjs
 *   node scripts/check-version.mjs --tag v0.2.0
 *   GITHUB_REF=refs/tags/v0.2.0 node scripts/check-version.mjs
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const errors = [];

function readJson(rel) {
  return JSON.parse(readFileSync(resolve(root, rel), "utf8"));
}

function readText(rel) {
  return readFileSync(resolve(root, rel), "utf8");
}

function fail(message) {
  errors.push(message);
}

const rootPkg = readJson("package.json");
const version = rootPkg.version;
if (!SEMVER.test(version)) {
  fail(`root package.json version must be strict SemVer X.Y.Z, got ${JSON.stringify(version)}`);
}

const workspacePkgs = [];
for (const dir of ["packages", "apps"]) {
  const abs = resolve(root, dir);
  if (!existsSync(abs)) continue;
  for (const name of readdirSync(abs)) {
    const rel = `${dir}/${name}/package.json`;
    if (existsSync(resolve(root, rel))) workspacePkgs.push(rel);
  }
}

for (const rel of workspacePkgs) {
  const pkg = readJson(rel);
  if (pkg.version !== version) {
    fail(`${rel} version ${pkg.version} does not match root ${version}`);
  }
}

const vendor = "apps/web/vendor/core/package.json";
if (existsSync(resolve(root, vendor))) {
  const pkg = readJson(vendor);
  if (pkg.version !== version) {
    fail(`${vendor} version ${pkg.version} does not match root ${version}`);
  }
}

for (const chart of ["helm/stypeless/Chart.yaml", "helm/voxforge/Chart.yaml"]) {
  if (!existsSync(resolve(root, chart))) continue;
  const text = readText(chart);
  const appVersion = text.match(/^appVersion:\s*"?([^"\n]+)"?/m)?.[1];
  if (appVersion !== version) {
    fail(`${chart} appVersion ${appVersion} does not match ${version}`);
  }
}

for (const values of ["helm/stypeless/values.yaml", "helm/voxforge/values.yaml"]) {
  if (!existsSync(resolve(root, values))) continue;
  const text = readText(values);
  const tag = text.match(/^\s*tag:\s*"?([^"\n]+)"?/m)?.[1];
  if (tag !== version) {
    fail(`${values} image tag ${tag} does not match ${version}`);
  }
}

const desktop = readJson("apps/desktop/package.json");
const artifactNames = [
  desktop.build?.dmg?.artifactName,
  desktop.build?.mac?.artifactName,
  desktop.build?.nsis?.artifactName,
  desktop.build?.portable?.artifactName,
  desktop.build?.win?.artifactName,
].filter(Boolean);
if (!artifactNames.length) {
  fail("apps/desktop/package.json must declare installer artifactName values");
}
for (const name of artifactNames) {
  if (!String(name).includes("${version}")) {
    fail(`desktop artifactName ${name} must include \${version} so installers are Stypeless-${version}-*`);
  }
  if (/1\.1\.0/.test(String(name))) {
    fail(`desktop artifactName ${name} still hard-codes the old 1.1.0 mismatch`);
  }
}

function tagFromEnv() {
  const explicit = process.argv.includes("--tag")
    ? process.argv[process.argv.indexOf("--tag") + 1]
    : "";
  if (explicit) return explicit;
  const ref = process.env.GITHUB_REF || process.env.STYLELESS_RELEASE_TAG || "";
  if (ref.startsWith("refs/tags/")) return ref.slice("refs/tags/".length);
  if (ref.startsWith("v")) return ref;
  return "";
}

const tag = tagFromEnv();
if (tag) {
  if (!/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag)) {
    fail(`git tag ${tag} must be vX.Y.Z`);
  } else if (tag !== `v${version}`) {
    fail(`git tag ${tag} does not match package.json version ${version} (expected v${version})`);
  }
  if (desktop.version !== version) {
    fail(`apps/desktop/package.json version ${desktop.version} does not match tag ${tag}`);
  }
}

if (errors.length) {
  console.error("version check failed:");
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`version check ok: ${version}${tag ? ` (tag ${tag})` : ""}`);
