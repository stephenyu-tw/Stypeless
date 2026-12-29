import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

describe("version check", () => {
  it("accepts the aligned 0.2.0 workspace versions", () => {
    const result = spawnSync(process.execPath, ["scripts/check-version.mjs"], { cwd: root, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.match(result.stdout, /0\.2\.0/);
  });

  it("rejects a mismatched release tag", () => {
    const result = spawnSync(process.execPath, ["scripts/check-version.mjs", "--tag", "v1.1.0"], {
      cwd: root,
      encoding: "utf8",
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /does not match/);
  });

  it("accepts the matching v0.2.0 tag", () => {
    const result = spawnSync(process.execPath, ["scripts/check-version.mjs", "--tag", "v0.2.0"], {
      cwd: root,
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
  });
});
