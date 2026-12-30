const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { resolve } = require("node:path");
const { createBatcher, trimSilence, prepareAsrChunks, DEFAULT_BATCH_SIZE } = require("../src/pcm-audio");
const { planFinalFlush, joinFinalTranscript, createSessionGate } = require("../src/dictation-session");
const { transcribeOrder, transcribeWithRouting, shouldProbeStudioFirst } = require("../src/asr-routing");
const { polishWithFallback, clampLlmTimeoutMs } = require("../src/llm-timeout");
const { mapContextToProfile, summarizeContext, normalizeContext } = require("../src/app-profile");
const { buildTrayMenuTemplate, loginItemSettings, statusLabel, readLaunchAtLogin } = require("../src/tray-menu");
const { pttAction, parseAccelerator, shouldUseNativePtt } = require("../src/hotkeys");
const { joinTranscriptSegments } = require("../src/hud-helpers");

describe("fixed-batch PCM chunking", () => {
  it("emits 2048-sample batches and keeps a remainder until flush", () => {
    const batcher = createBatcher(DEFAULT_BATCH_SIZE);
    const first = new Float32Array(128).fill(0.1);
    for (let i = 0; i < 16; i += 1) batcher.push(first);
    assert.equal(batcher.pendingLength(), 0);
    const ready = batcher.drain();
    assert.equal(ready.length, 1);
    assert.equal(ready[0].length, 2048);

    batcher.push(new Float32Array(3000).fill(0.2));
    assert.equal(batcher.pendingLength(), 3000 - 2048);
    const flushed = batcher.drain();
    assert.equal(flushed[0].length, 2048);
    assert.equal(flushed[1].length, 3000 - 2048);
  });
});

describe("leading/trailing silence trim", () => {
  it("removes dead air while keeping a short pad around speech", () => {
    const sampleRate = 16000;
    const silence = new Float32Array(sampleRate * 0.4);
    const voice = new Float32Array(sampleRate * 0.3).fill(0.2);
    const tail = new Float32Array(sampleRate * 0.5);
    const input = new Float32Array(silence.length + voice.length + tail.length);
    input.set(silence, 0);
    input.set(voice, silence.length);
    input.set(tail, silence.length + voice.length);
    const trimmed = trimSilence(input, { sampleRate, padMs: 120, threshold: 0.012 });
    assert.equal(trimmed.silent, false);
    assert.equal(trimmed.trimmed, true);
    assert.ok(trimmed.samples.length < input.length);
    assert.ok(trimmed.start > 0);
    assert.ok(trimmed.end < input.length);
    assert.ok(trimmed.samples.length >= voice.length);
  });

  it("marks fully silent buffers so ASR is skipped", () => {
    const trimmed = trimSilence(new Float32Array(1600), { sampleRate: 16000 });
    assert.equal(trimmed.silent, true);
    assert.equal(trimmed.samples.length, 0);
    const prepared = prepareAsrChunks([new Float32Array(800)], 16000);
    assert.equal(prepared.silent, true);
  });
});

describe("non-blocking stop tail flush", () => {
  it("sends only the unsent tail when no partial is in flight", () => {
    const plan = planFinalFlush({ progressiveBusy: false, sentChunks: 4, totalChunks: 7, lastPartial: "hello" });
    assert.equal(plan.mode, "tail");
    assert.equal(plan.from, 4);
    assert.equal(plan.to, 7);
    assert.equal(plan.ignoreInFlight, true);
    assert.equal(
      joinFinalTranscript({ plan, lastPartial: "hello", asrText: "world", joinSegments: joinTranscriptSegments }),
      "hello world",
    );
  });

  it("ignores a stale in-flight partial and transcribes the complete buffer", () => {
    const plan = planFinalFlush({ progressiveBusy: true, sentChunks: 2, totalChunks: 9, lastPartial: "stale" });
    assert.equal(plan.mode, "full");
    assert.equal(plan.ignorePartial, true);
    assert.equal(plan.from, 0);
    assert.equal(
      joinFinalTranscript({ plan, lastPartial: "stale", asrText: "final transcript", joinSegments: joinTranscriptSegments }),
      "final transcript",
    );
    const gate = createSessionGate();
    const first = gate.next();
    gate.next();
    assert.equal(gate.isCurrent(first), false);
  });
});

describe("direct local ASR routing", () => {
  it("prefers warmed local backends in local-free mode", async () => {
    assert.deepEqual(transcribeOrder("local-free"), ["qwen", "whisper", "studio"]);
    assert.equal(shouldProbeStudioFirst("local-free"), false);
    assert.equal(shouldProbeStudioFirst("cloud-turbo"), true);
    const seen = [];
    const result = await transcribeWithRouting({
      mode: "local-free",
      studio: async () => {
        seen.push("studio");
        return { ok: true, status: 200, data: { text: "studio" } };
      },
      qwen: async () => {
        seen.push("qwen");
        return { ok: false, status: 503, data: { error: "down" } };
      },
      whisper: async () => {
        seen.push("whisper");
        return { ok: true, status: 200, data: { text: "本機辨識" } };
      },
    });
    assert.deepEqual(seen, ["qwen", "whisper"]);
    assert.equal(result.backend, "whisper");
    assert.equal(result.data.text, "本機辨識");
  });
});

describe("LLM polish timeout fallback", () => {
  it("returns deterministic rules text when polish exceeds the short timeout", async () => {
    assert.equal(clampLlmTimeoutMs(3000), 3000);
    const started = Date.now();
    const result = await polishWithFallback({
      rulesText: "規則清理後的句子。",
      timeoutMs: 1500,
      polish: () => new Promise((resolve) => setTimeout(() => resolve({ text: "LLM rewrite", used: true }), 4000)),
    });
    assert.equal(result.timedOut, true);
    assert.equal(result.text, "規則清理後的句子。");
    assert.equal(result.provider, "rules");
    assert.ok(Date.now() - started < 2500);
  });

  it("falls back immediately when polish throws", async () => {
    const result = await polishWithFallback({
      rulesText: "keep rules",
      timeoutMs: 3000,
      polish: async () => {
        throw new Error("ollama down");
      },
    });
    assert.equal(result.text, "keep rules");
    assert.equal(result.used, false);
  });
});

describe("AX context profile mapping", () => {
  it("maps bundle id and window title onto style profiles", () => {
    assert.equal(mapContextToProfile({ bundleId: "com.tinyspeck.slackmacgap", appName: "Slack" }).profile, "slack");
    assert.equal(mapContextToProfile({ bundleId: "com.apple.mail", appName: "Mail" }).profile, "email");
    assert.equal(mapContextToProfile({ appName: "Notion", windowTitle: "Sprint notes" }).profile, "notion");
    assert.equal(mapContextToProfile({ bundleId: "com.microsoft.VSCode", appName: "Code" }).profile, "vscode");
    assert.equal(mapContextToProfile({ appName: "LINE" }).profile, "line");
  });

  it("falls back to the configured profile when AX data is missing", () => {
    const mapped = mapContextToProfile(normalizeContext({}), "email");
    assert.equal(mapped.profile, "email");
    assert.equal(mapped.source, "fallback");
    assert.equal(summarizeContext({ appName: "Safari", windowTitle: "Inbox" }), "Safari · Inbox");
  });
});

describe("tray and login item settings", () => {
  it("builds a menu with status, settings, launch at login, and quit", () => {
    const clicks = [];
    const template = buildTrayMenuTemplate({
      status: "listening",
      launchAtLogin: true,
      handlers: {
        openSettings: () => clicks.push("settings"),
        toggleLaunchAtLogin: () => clicks.push("login"),
        quit: () => clicks.push("quit"),
      },
    });
    assert.equal(statusLabel("polishing"), "Polishing");
    assert.equal(template[0].label, "Stypeless · Listening");
    assert.equal(template.find((item) => item.id === "launch-at-login").checked, true);
    assert.equal(template.find((item) => item.id === "settings").label, "Settings");
    assert.equal(template.find((item) => item.id === "quit").label, "Quit Stypeless");
    assert.deepEqual(loginItemSettings(true), { openAtLogin: true, openAsHidden: true });
    assert.equal(readLaunchAtLogin({ openAtLogin: true }), true);
  });
});

describe("push-to-talk state machine", () => {
  it("starts on keydown and stops on keyup without toggling", () => {
    assert.equal(pttAction({ phase: "down", listening: false, session: "idle" }), "start");
    assert.equal(pttAction({ phase: "up", listening: true, session: "listening" }), "stop");
    assert.equal(pttAction({ phase: "down", listening: true, session: "listening" }), "ignore");
    assert.equal(parseAccelerator("Alt+Space").key, "Space");
    assert.equal(shouldUseNativePtt({ platform: "darwin", helperReady: true }), true);
    assert.equal(shouldUseNativePtt({ platform: "linux", helperReady: true }), false);
  });
});

describe("mac helper build guard", () => {
  it("skips Swift compilation on non-macOS hosts", () => {
    if (process.platform === "darwin") return;
    const result = spawnSync(process.execPath, [resolve(__dirname, "../scripts/build-mac-helper.mjs")], { encoding: "utf8" });
    assert.equal(result.status, 0);
    assert.match(result.stdout, /skip compile/);
  });
});
