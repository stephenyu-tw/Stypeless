import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { silentWav } from "../lib/silent-wav.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

async function waitFor(origin, predicate, timeoutMs = 8000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(`${origin}/health`);
      const body = await response.json().catch(() => ({}));
      if (predicate(response, body)) return { response, body };
    } catch {
      await delay(50);
    }
  }
  throw new Error(`ASR daemon at ${origin} did not reach the expected state`);
}

describe("local ASR warm lifecycle", () => {
  const port = 18178;
  const origin = `http://127.0.0.1:${port}`;
  let child;

  before(async () => {
    child = spawn(process.execPath, ["scripts/local-asr-server.mjs"], {
      cwd: root,
      env: { ...process.env, STYPELESS_TEST_STUB: "1", STYLELESS_ASR_PORT: String(port) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    await waitFor(origin, (response, body) => response.ok && body.ready === true);
  });

  after(() => {
    child?.kill();
  });

  it("loads the model before accepting traffic and stays warm", async () => {
    const health = await fetch(`${origin}/health`).then((res) => res.json());
    assert.equal(health.modelWarm, true);
    assert.equal(health.ready, true);
    assert.equal(health.status, "warm");
    const first = await transcribe(origin, "en");
    const second = await transcribe(origin, "en");
    assert.equal(first.modelWarm, true);
    assert.ok(second.latencyMs <= first.latencyMs + 50);
    assert.match(second.text, /warm|ready|Stypeless/i);
  });

  it("returns language-specific stub transcripts for ZH/EN/JA/VI only in test stub mode", async () => {
    assert.match((await transcribe(origin, "zh")).text, /預熱|本機/);
    assert.match((await transcribe(origin, "ja")).text, /ローカル|準備/);
    assert.match((await transcribe(origin, "vi")).text, /local|sẵn sàng/i);
  });
});

describe("local ASR refuses fake transcripts without a real model", () => {
  const port = 18179;
  const origin = `http://127.0.0.1:${port}`;
  let child;

  before(async () => {
    child = spawn(process.execPath, ["scripts/local-asr-server.mjs"], {
      cwd: root,
      env: {
        ...process.env,
        STYPELESS_TEST_STUB: "",
        STYLELESS_ASR_STUB: "",
        WHISPER_CPP_MODEL: "",
        LOCAL_QWEN_ASR_URL: "",
        STYLELESS_ASR_PORT: String(port),
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    await waitFor(origin, (response) => response.status === 503);
  });

  after(() => {
    child?.kill();
  });

  it("reports not ready and refuses canned transcripts", async () => {
    const health = await fetch(`${origin}/health`);
    const body = await health.json();
    assert.equal(health.status, 503);
    assert.equal(body.ready, false);
    const form = new FormData();
    form.set("file", new Blob([silentWav({ durationMs: 600 })], { type: "audio/wav" }), "clip.wav");
    const response = await fetch(`${origin}/inference`, { method: "POST", body: form });
    const payload = await response.json();
    assert.equal(response.status, 503);
    assert.equal(payload.error, "model_not_ready");
    assert.equal(payload.text, undefined);
  });

  it("listens immediately and rejects non-local CORS origins", async () => {
    const health = await fetch(`${origin}/health`, { headers: { origin: "https://evil.example" } });
    assert.equal(health.status, 503);
    assert.equal(health.headers.get("access-control-allow-origin"), null);
    const local = await fetch(`${origin}/health`, { headers: { origin: "http://127.0.0.1:3000" } });
    assert.equal(local.headers.get("access-control-allow-origin"), "http://127.0.0.1:3000");
  });
});

async function transcribe(origin, language) {
  const form = new FormData();
  form.set("file", new Blob([silentWav({ durationMs: 600 })], { type: "audio/wav" }), "clip.wav");
  form.set("language", language);
  const response = await fetch(`${origin}/v1/audio/transcriptions`, { method: "POST", body: form });
  assert.equal(response.status, 200);
  return response.json();
}
