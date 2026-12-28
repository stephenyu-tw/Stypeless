import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { silentWav } from "../lib/silent-wav.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const port = 18178;
const origin = `http://127.0.0.1:${port}`;
let child;

async function waitReady() {
  const started = Date.now();
  while (Date.now() - started < 8000) {
    try {
      const response = await fetch(`${origin}/health`);
      if (response.ok) return response.json();
    } catch {
      await delay(50);
    }
  }
  throw new Error("ASR daemon did not start");
}

describe("local ASR warm lifecycle", () => {
  before(async () => {
    child = spawn(process.execPath, ["scripts/local-asr-server.mjs"], {
      cwd: root,
      env: { ...process.env, STYLELESS_ASR_STUB: "1", STYLELESS_ASR_PORT: String(port) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    await waitReady();
  });

  after(() => {
    child?.kill();
  });

  it("loads the model before accepting traffic and stays warm", async () => {
    const health = await fetch(`${origin}/health`).then((res) => res.json());
    assert.equal(health.modelWarm, true);
    assert.equal(health.status, "warm");
    const first = await transcribe("en");
    const second = await transcribe("en");
    assert.equal(first.modelWarm, true);
    assert.ok(second.latencyMs <= first.latencyMs + 50);
    assert.match(second.text, /warm|ready|Stypeless/i);
  });

  it("returns language-specific stub transcripts for ZH/EN/JA/VI", async () => {
    assert.match((await transcribe("zh")).text, /預熱|本機/);
    assert.match((await transcribe("ja")).text, /ローカル|準備/);
    assert.match((await transcribe("vi")).text, /local|sẵn sàng/i);
  });
});

async function transcribe(language) {
  const form = new FormData();
  form.set("file", new Blob([silentWav({ durationMs: 600 })], { type: "audio/wav" }), "clip.wav");
  form.set("language", language);
  const response = await fetch(`${origin}/v1/audio/transcriptions`, { method: "POST", body: form });
  assert.equal(response.status, 200);
  return response.json();
}
