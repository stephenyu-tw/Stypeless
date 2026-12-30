const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { resolve } = require("node:path");
const { createBatcher, trimSilence, prepareAsrChunks, DEFAULT_BATCH_SIZE } = require("../src/pcm-audio");
const { planFinalFlush, joinFinalTranscript, createSessionGate } = require("../src/dictation-session");
const { transcribeOrder, transcribeWithRouting, shouldProbeStudioFirst } = require("../src/asr-routing");
const { polishWithFallback, clampLlmTimeoutMs, withTimeout } = require("../src/llm-timeout");
const { mapContextToProfile, summarizeContext, normalizeContext } = require("../src/app-profile");
const { buildTrayMenuTemplate, loginItemSettings, statusLabel, readLaunchAtLogin } = require("../src/tray-menu");
const { pttAction, parseAccelerator, shouldUseNativePtt, hotkeysChanged } = require("../src/hotkeys");
const { joinTranscriptSegments } = require("../src/hud-helpers");
const { simulateWorkletCapture, createChunkCursor } = require("../src/capture-session");
const { shouldFallbackToOsascript, pasteFailureNotice } = require("../src/paste-policy");
const { createMacHelperClient } = require("../src/mac-helper");
const { EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");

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
    assert.equal(pttAction({ phase: "down", listening: false, session: "stopping", held: true }), "defer-start");
    assert.equal(pttAction({ phase: "idle", listening: false, session: "idle", held: true }), "start");
    assert.equal(parseAccelerator("Alt+Space").key, "Space");
    assert.equal(hotkeysChanged({ toggleHotkey: "A", pttHotkey: "B" }, { toggleHotkey: "A", pttHotkey: "B" }), false);
    assert.equal(hotkeysChanged({ toggleHotkey: "A", pttHotkey: "B" }, { toggleHotkey: "A", pttHotkey: "C" }), true);
    assert.equal(shouldUseNativePtt({ platform: "darwin", helperReady: true }), true);
    assert.equal(shouldUseNativePtt({ platform: "linux", helperReady: true }), false);
  });
});

describe("B1 tail flush keeps a non-multiple-of-2048 stream", () => {
  it("loses no samples when stop waits for the worklet flush", () => {
    const kept = simulateWorkletCapture(2500, { batchSize: 2048, quantum: 128 });
    assert.equal(kept.samples, 2500);
    const dropped = simulateWorkletCapture(2500, { batchSize: 2048, quantum: 128, dropTailBeforeFlush: true });
    assert.ok(dropped.samples < 2500);
    assert.equal(dropped.samples, 2048);
  });
});

describe("B2 cross-turn sentChunks isolation", () => {
  it("ignores Turn 1 progressive completion after Turn 2 has started", async () => {
    const gate = createSessionGate();
    const cursor = createChunkCursor(gate);
    const turn1 = gate.next();
    let resolveTurn1;
    const turn1Progressive = new Promise((resolve) => {
      resolveTurn1 = resolve;
    }).then(() => {
      cursor.commit(turn1, 6, true);
      return cursor.value();
    });
    gate.next();
    cursor.reset();
    const turn2 = gate.current();
    cursor.commit(turn2, 1, true);
    resolveTurn1();
    const afterLateTurn1 = await turn1Progressive;
    assert.equal(afterLateTurn1, 1);
    assert.equal(cursor.value(), 1);
  });
});

describe("paste fallback policy", () => {
  it("falls back only when the helper explicitly did not paste", () => {
    assert.equal(shouldFallbackToOsascript({ helperReady: false }), true);
    assert.equal(shouldFallbackToOsascript({ helperReady: true, native: { ok: false, error: "accessibility_denied" } }), true);
    assert.equal(shouldFallbackToOsascript({ helperReady: true, native: { ok: false, error: "helper_timeout" } }), false);
    assert.equal(shouldFallbackToOsascript({ helperReady: true, native: { ok: false, error: "helper_exited" } }), false);
    assert.equal(pasteFailureNotice({ error: "helper_timeout" }).clipboardPreserved, true);
  });
});

describe("AX secure field sanitizing", () => {
  it("drops selected text from password fields", () => {
    const secure = normalizeContext({ role: "AXSecureTextField", selectedText: "hunter2" });
    assert.equal(secure.selectedText, "");
    const normal = normalizeContext({ role: "AXTextField", selectedText: "hello" });
    assert.equal(normal.selectedText, "hello");
  });
});

describe("LLM late rejection safety", () => {
  it("does not surface an unhandled rejection after timeout", async () => {
    let unhandled = false;
    const onUnhandled = () => {
      unhandled = true;
    };
    process.on("unhandledRejection", onUnhandled);
    const late = new Promise((_, reject) => setTimeout(() => reject(new Error("late boom")), 40));
    const result = await withTimeout(late, 10, () => ({ timedOut: true }));
    assert.equal(result.timedOut, true);
    await new Promise((resolve) => setTimeout(resolve, 60));
    process.removeListener("unhandledRejection", onUnhandled);
    assert.equal(unhandled, false);
  });
});

function createFakeHelper(options = {}) {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stdin = new PassThrough();
  child.stderr = new PassThrough();
  child.killed = false;
  child.kill = () => {
    child.killed = true;
    child.emit("exit", 0);
  };
  child.stdin.on("data", (buf) => {
    if (options.ignoreStdin) return;
    let message;
    try {
      message = JSON.parse(String(buf));
    } catch {
      return;
    }
    if (options.malformed) {
      child.stdout.write("not-json\n");
      return;
    }
    if (message.cmd === "quit") {
      child.stdout.write(`${JSON.stringify({ id: message.id, ok: true })}\n`);
      return;
    }
    child.stdout.write(`${JSON.stringify({ id: message.id, ok: true, echo: message.cmd })}\n`);
  });
  if (options.ready !== false) {
    setImmediate(() => child.stdout.write(`${JSON.stringify({ event: "ready", version: "test" })}\n`));
  }
  return child;
}

describe("mac-helper IPC edge cases", () => {
  it("starts, answers requests, and ignores malformed JSON", async () => {
    const child = createFakeHelper({ malformed: false });
    const helper = createMacHelperClient({
      platform: "darwin",
      spawnFn: () => child,
      binaryPath: "/tmp/fake-stypeless-helper",
      autoRestart: false,
    });
    const started = await helper.start();
    assert.equal(started.ok, true);
    child.stdout.write("not-json\n");
    const ping = await helper.request("ping", {}, 500);
    assert.equal(ping.ok, true);
    await helper.stop();
  });

  it("kills a helper that never becomes ready", async () => {
    const child = createFakeHelper({ ready: false });
    const helper = createMacHelperClient({
      platform: "darwin",
      spawnFn: () => child,
      binaryPath: "/tmp/fake-stypeless-helper",
      autoRestart: false,
      startTimeoutMs: 40,
    });
    const started = await helper.start();
    assert.equal(started.ok, false);
    assert.equal(started.error, "helper_start_timeout");
    assert.equal(child.killed, true);
  });

  it("returns helper_timeout and helper_exited without throwing", async () => {
    const child = createFakeHelper({ ignoreStdin: true });
    const helper = createMacHelperClient({
      platform: "darwin",
      spawnFn: () => child,
      binaryPath: "/tmp/fake-stypeless-helper",
      autoRestart: false,
    });
    await helper.start();
    const timed = await helper.request("paste", {}, 30);
    assert.equal(timed.error, "helper_timeout");
    child.emit("exit", 1);
    const exited = await helper.request("paste", {}, 30);
    assert.equal(exited.ok, false);
    await helper.stop();
  });

  it("survives stdin EPIPE errors", async () => {
    const child = createFakeHelper();
    const helper = createMacHelperClient({
      platform: "darwin",
      spawnFn: () => child,
      binaryPath: "/tmp/fake-stypeless-helper",
      autoRestart: false,
    });
    await helper.start();
    child.stdin.emit("error", Object.assign(new Error("write EPIPE"), { code: "EPIPE" }));
    const result = await helper.request("ping", {}, 200);
    assert.equal(typeof result.ok, "boolean");
    await helper.stop();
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
