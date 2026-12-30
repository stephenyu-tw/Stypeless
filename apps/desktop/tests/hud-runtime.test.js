const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { joinTranscriptSegments } = require("../src/hud-helpers");
const { createClipboardRestoreController } = require("../src/clipboard-restore");
const { resolveAppleApiKeyPath } = require("../scripts/apple-api-key");
const { mkdtempSync, writeFileSync, readFileSync: readFs, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const root = resolve(__dirname, "..");

describe("HUD incremental capture helpers", () => {
  it("joins CJK segments without inserting spaces and keeps Latin spaces", () => {
    assert.equal(joinTranscriptSegments("今天開會", "討論進度"), "今天開會討論進度");
    assert.equal(joinTranscriptSegments("明日確認", "します"), "明日確認します");
    assert.equal(joinTranscriptSegments("ship the", "dashboard"), "ship the dashboard");
    assert.equal(joinTranscriptSegments("xin chào", "anh"), "xin chào anh");
    assert.equal(joinTranscriptSegments("今天開會。", "討論進度"), "今天開會。討論進度");
    assert.equal(joinTranscriptSegments("今天開會，", "討論進度"), "今天開會，討論進度");
  });

  it("locks the chunk cursor, skips empty slices, and does not block stop on partials", () => {
    const hud = readFileSync(resolve(root, "src/hud.html"), "utf8");
    assert.match(hud, /const endIdx = pcmChunks\.length/);
    assert.match(hud, /pcmChunks\.slice\(sentChunks, endIdx\)/);
    assert.match(hud, /chunkCursor\.commit\(generation, endIdx/);
    assert.match(hud, /flush-complete/);
    assert.match(hud, /waitForFlush/);
    assert.match(hud, /if \(!slice\.length\) return \{ text: "", latencyMs: 0, ok: true, status: 200 \}/);
    assert.doesNotMatch(hud, /if \(!slice\.length\) return \{ text: lastPartial/);
    assert.doesNotMatch(hud, /await progressivePromise/);
    assert.match(hud, /planFinalFlush/);
    assert.match(hud, /sessionGate\.next\(\)/);
    assert.match(hud, /onPttDown/);
    assert.match(hud, /onPttUp/);
    assert.match(hud, /prewarmCapture/);
    assert.match(hud, /session === "starting" \|\| session === "stopping"/);
    assert.match(hud, /Local speech model not running — open Settings for setup/);
    assert.match(hud, /Copied to clipboard — press Cmd\+V to paste/);
  });
});

describe("clipboard restore controller", () => {
  it("cancels a pending restore when a new paste starts", async () => {
    const controller = createClipboardRestoreController();
    let restored = 0;
    const first = controller.begin();
    controller.schedule(first.generation ?? first, () => {
      restored += 1;
    }, 30);
    const second = controller.begin();
    controller.schedule(second.generation ?? second, () => {
      restored += 10;
    }, 30);
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(restored, 10);
  });

  it("reuses the original clipboard snapshot across a rapid double paste", async () => {
    const controller = createClipboardRestoreController();
    let clipboard = "ORIGINAL";
    const paste = (text) => {
      const { generation, snapshot } = controller.begin(() => ({ text: clipboard, html: "" }));
      clipboard = text;
      controller.schedule(generation, () => {
        if (clipboard === text) clipboard = snapshot.text;
      }, 200);
    };
    paste("DICTATION_A");
    await new Promise((resolve) => setTimeout(resolve, 100));
    paste("DICTATION_B");
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.equal(clipboard, "ORIGINAL");
  });
});

describe("Apple API key resolution", () => {
  it("accepts either a .p8 path or raw key contents", () => {
    const dir = mkdtempSync(join(tmpdir(), "stypeless-key-"));
    const keyPath = join(dir, "AuthKey.p8");
    writeFileSync(keyPath, "-----BEGIN KEY-----\nabc\n-----END KEY-----\n");
    const fromPath = resolveAppleApiKeyPath(keyPath);
    assert.equal(fromPath.keyPath, keyPath);
    const fromContent = resolveAppleApiKeyPath("-----BEGIN KEY-----\nabc\n-----END KEY-----\n");
    assert.notEqual(fromContent.keyPath, keyPath);
    assert.match(readFs(fromContent.keyPath, "utf8"), /BEGIN KEY/);
    fromContent.cleanup();
    rmSync(dir, { recursive: true, force: true });
  });
});

describe("desktop fallback wiring", () => {
  it("keeps dictated text on the clipboard when paste fails and probes both local ASR ports", () => {
    const main = readFileSync(resolve(root, "src/main.js"), "utf8");
    assert.match(main, /clipboardPreserved: true/);
    assert.match(main, /isTrustedAccessibilityClient\(true\)/);
    assert.match(main, /127\.0\.0\.1:8000\/v1\/audio\/transcriptions/);
    assert.match(main, /127\.0\.0\.1:8178\/inference/);
    assert.match(main, /\/opt\/homebrew\/bin/);
    assert.match(main, /bundle\.mjs/);
    assert.match(main, /README\.md#100-local-0-api-cost/);
    assert.match(main, /asrChild\.kill\(\)/);
    assert.match(main, /status === "unavailable"/);
    assert.match(main, /after\.status === "warming"/);
    assert.match(main, /osascriptPaste/);
    assert.match(main, /transcribeWithRouting/);
    assert.match(main, /setLoginItemSettings/);
    assert.match(main, /watchPtt/);
    assert.match(main, /unwatchPtt/);
    assert.match(main, /shouldFallbackToOsascript/);
    assert.match(main, /}, 700\);/);
    assert.doesNotMatch(main, /via === "native" \? 280/);
    const settings = readFileSync(resolve(root, "src/settings.html"), "utf8");
    assert.match(settings, /Open Local Setup Guide/);
    assert.match(settings, /openSetupDocs/);
    assert.match(settings, /brew install ollama whisper-cpp/);
    assert.match(settings, /Launch at Login/);
    assert.doesNotMatch(settings, /bash scripts\/setup-local\.sh/);
  });
});
