#!/usr/bin/env node
/**
 * Persistent local ASR supervisor.
 *
 * Keeps a real whisper-server / OpenAI-compatible backend warm in memory.
 * Stub transcripts are available only when STYPELESS_TEST_STUB=1.
 */
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { silentWav } from "./lib/silent-wav.mjs";

const PORT = Number(process.env.STYLELESS_ASR_PORT || process.env.PORT || 8178);
const HOST = process.env.STYLELESS_ASR_HOST || "127.0.0.1";
const TEST_STUB = process.env.STYPELESS_TEST_STUB === "1" || process.env.STYPELESS_TEST_STUB === "true";
const WHISPER_SERVER_PORT = Number(process.env.WHISPER_SERVER_PORT || PORT + 1);

const state = {
  status: "starting",
  ready: false,
  modelWarm: false,
  backend: "none",
  model: process.env.STYLELESS_ASR_MODEL || "whisper-large-v3-turbo",
  loadMs: 0,
  lastError: null,
  requests: 0,
  warmRequests: 0,
  stub: TEST_STUB,
};

let whisperChild = null;
let shuttingDown = false;
let restartDelayMs = 400;
let restartTimer = null;
let loading = null;
let warmingUp = false;

function which(bin) {
  const result = spawnSync(process.platform === "win32" ? "where" : "which", [bin], { encoding: "utf8" });
  return result.status === 0 ? result.stdout.split(/\r?\n/).find(Boolean) : "";
}

function detectBackend() {
  if (TEST_STUB) return { backend: "stub", model: "stypeless-test-stub" };
  const whisperServer = process.env.WHISPER_SERVER_BIN || which("whisper-server");
  const whisperModel = process.env.WHISPER_CPP_MODEL || "";
  if (whisperServer && whisperModel && existsSync(whisperModel)) {
    return { backend: "whisper-server", bin: whisperServer, model: whisperModel };
  }
  const qwen = process.env.LOCAL_QWEN_ASR_URL || "";
  if (qwen) return { backend: "openai-compat", url: qwen, model: process.env.LOCAL_QWEN_ASR_MODEL || "Qwen3-ASR-1.7B" };
  return { backend: "unavailable", model: "" };
}

const detected = detectBackend();
state.backend = detected.backend;
state.model = detected.model || state.model;

function writeTempWav() {
  const dir = mkdtempSync(join(tmpdir(), "stypeless-asr-"));
  const file = join(dir, "warmup.wav");
  writeFileSync(file, silentWav({ durationMs: 400 }));
  return file;
}

async function waitForHttp(url, timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(500) });
      if (response.ok) return true;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
  return false;
}

async function startWhisperServer() {
  whisperChild = spawn(
    detected.bin,
    ["-m", detected.model, "--port", String(WHISPER_SERVER_PORT), "--host", "127.0.0.1"],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  whisperChild.on("exit", (code) => {
    state.ready = false;
    state.modelWarm = false;
    whisperChild = null;
    if (shuttingDown) return;
    state.status = "restarting";
    state.lastError = `whisper-server exited with code ${code}`;
    scheduleWhisperRestart();
  });
  const ready = await waitForHttp(`http://127.0.0.1:${WHISPER_SERVER_PORT}/`);
  if (!ready) {
    state.lastError = "whisper-server did not become ready";
    return false;
  }
  return true;
}

async function warmupInference() {
  const wav = silentWav({ durationMs: 400 });
  const result = await transcribe({ language: "en" }, { filename: "warmup.wav", bytes: wav });
  return result;
}

function scheduleWhisperRestart() {
  if (shuttingDown || detected.backend !== "whisper-server") return;
  clearTimeout(restartTimer);
  restartTimer = setTimeout(() => {
    loadModel().catch((error) => {
      state.status = "failed";
      state.lastError = error instanceof Error ? error.message : "whisper-server restart failed";
      scheduleWhisperRestart();
    });
  }, restartDelayMs);
  restartDelayMs = Math.min(restartDelayMs * 2, 10000);
}

async function loadModel() {
  if (loading) return loading;
  loading = loadModelOnce().finally(() => {
    loading = null;
  });
  return loading;
}

async function loadModelOnce() {
  const started = Date.now();
  state.status = "warming";
  state.ready = false;
  state.modelWarm = false;

  if (detected.backend === "unavailable") {
    state.status = "unavailable";
    state.lastError = "No local ASR backend is configured. Set WHISPER_CPP_MODEL and install whisper-server, or start Qwen3-ASR.";
    state.loadMs = Date.now() - started;
    return;
  }

  if (detected.backend === "stub") {
    await new Promise((resolve) => setTimeout(resolve, Number(process.env.STYLELESS_ASR_STUB_LOAD_MS || 15)));
  } else if (detected.backend === "whisper-server") {
    const startedServer = await startWhisperServer();
    if (!startedServer) {
      state.status = "failed";
      state.loadMs = Date.now() - started;
      scheduleWhisperRestart();
      return;
    }
  } else if (detected.backend === "openai-compat") {
    const origin = new URL(detected.url).origin;
    const ready = (await waitForHttp(`${origin}/health`, 3000)) || (await waitForHttp(`${origin}/v1/models`, 3000));
    if (!ready) {
      state.status = "failed";
      state.lastError = `OpenAI-compatible ASR at ${detected.url} is not reachable`;
      state.loadMs = Date.now() - started;
      return;
    }
  }

  warmingUp = true;
  try {
    await warmupInference();
    state.ready = true;
    state.modelWarm = true;
    state.status = "warm";
    restartDelayMs = 400;
  } catch (error) {
    state.ready = false;
    state.modelWarm = false;
    state.status = "failed";
    state.lastError = error instanceof Error ? error.message : "warmup inference failed";
  } finally {
    warmingUp = false;
  }
  state.loadMs = Date.now() - started;
}

function parseMultipart(buffer, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || "");
  if (!match) return { fields: {}, file: null };
  const boundary = Buffer.from(`--${match[1] || match[2]}`);
  const fields = {};
  let file = null;
  let start = buffer.indexOf(boundary);
  while (start !== -1) {
    const next = buffer.indexOf(boundary, start + boundary.length);
    if (next === -1) break;
    const part = buffer.subarray(start + boundary.length, next);
    const headerEnd = part.indexOf("\r\n\r\n");
    if (headerEnd !== -1) {
      const headers = part.subarray(0, headerEnd).toString("utf8");
      let body = part.subarray(headerEnd + 4);
      if (body.subarray(-2).toString() === "\r\n") body = body.subarray(0, -2);
      const name = /name="([^"]+)"/.exec(headers)?.[1];
      const filename = /filename="([^"]+)"/.exec(headers)?.[1];
      if (name && filename) file = { filename, bytes: Buffer.from(body) };
      else if (name) fields[name] = body.toString("utf8").trim();
    }
    start = next;
  }
  return { fields, file };
}

function stubTranscript(fields, file) {
  const language = fields.language || "auto";
  if (!file || file.bytes.length < 64) return "";
  const samples = {
    zh: "本機模型已預熱完成",
    "zh-TW": "本機模型已預熱完成",
    en: "The local model is warm and ready.",
    ja: "ローカルモデルの準備ができました。",
    vi: "Mô hình local đã sẵn sàng.",
    auto: "Stypeless local ASR is warm.",
  };
  return samples[language] || samples.auto;
}

async function forwardInference(endpoint, fields, file) {
  const form = new FormData();
  form.set("file", new Blob([file.bytes], { type: "audio/wav" }), file.filename || "speech.wav");
  form.set("language", fields.language || "auto");
  form.set("response_format", "json");
  form.set("temperature", "0");
  const response = await fetch(endpoint, { method: "POST", body: form, signal: AbortSignal.timeout(60000) });
  if (!response.ok) {
    const error = new Error(`ASR backend returned ${response.status}`);
    error.status = response.status;
    throw error;
  }
  const data = await response.json().catch(() => ({}));
  return typeof data.text === "string" ? data.text : "";
}

async function transcribe(fields, file) {
  const started = Date.now();
  state.requests += 1;
  if (state.modelWarm) state.warmRequests += 1;
  if (!state.ready && !warmingUp) {
    const error = new Error(state.lastError || "local ASR model is not ready");
    error.status = 503;
    throw error;
  }

  let text = "";
  if (detected.backend === "stub") {
    text = stubTranscript(fields, file);
  } else if (detected.backend === "whisper-server" && file) {
    text = await forwardInference(`http://127.0.0.1:${WHISPER_SERVER_PORT}/inference`, fields, file);
  } else if (detected.backend === "openai-compat" && file) {
    text = await forwardInference(detected.url, fields, file);
  } else {
    const error = new Error("local ASR backend is unavailable");
    error.status = 503;
    throw error;
  }

  return {
    text,
    language: fields.language || "auto",
    backend: state.backend,
    modelWarm: state.modelWarm,
    stub: TEST_STUB,
    latencyMs: Date.now() - started,
  };
}

function corsOrigin(req) {
  const origin = req.headers.origin || "";
  if (!origin) return "http://127.0.0.1";
  try {
    const url = new URL(origin);
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return origin;
  } catch {
    return "";
  }
  return "";
}

function corsHeaders(req) {
  const origin = corsOrigin(req);
  return origin
    ? {
        "access-control-allow-origin": origin,
        "access-control-allow-headers": "content-type,authorization",
        "access-control-allow-methods": "GET,POST,OPTIONS",
        vary: "Origin",
      }
    : { vary: "Origin" };
}

function json(req, res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
    ...corsHeaders(req),
  });
  res.end(payload);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

const server = createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, corsHeaders(req));
      res.end();
      return;
    }
    const url = new URL(req.url || "/", `http://${HOST}:${PORT}`);
    if (req.method === "GET" && (url.pathname === "/health" || url.pathname === "/v1/health")) {
      json(req, res, state.ready ? 200 : 503, {
        ok: state.ready,
        ready: state.ready,
        ...state,
        status: state.ready ? state.status : state.status === "unavailable" || state.status === "failed" ? state.status : "warming",
      });
      return;
    }
    if (req.method === "GET" && url.pathname === "/v1/models") {
      if (!state.ready) {
        json(req, res, 503, { error: "model_not_ready", ready: false, status: "warming" });
        return;
      }
      json(req, res, 200, {
        object: "list",
        data: [{ id: state.model, object: "model", owned_by: "stypeless", warm: state.modelWarm }],
      });
      return;
    }
    if (req.method === "POST" && url.pathname === "/warmup") {
      if (!state.ready) await loadModel();
      if (!state.ready) {
        json(req, res, 503, { ok: false, ready: false, error: state.lastError, status: "warming", ...state });
        return;
      }
      const warm = await transcribe({ language: "en" }, { filename: "warmup.wav", bytes: silentWav({ durationMs: 400 }) });
      json(req, res, 200, { ok: true, ready: true, ...state, warmup: warm });
      return;
    }
    if (req.method === "POST" && (url.pathname === "/v1/audio/transcriptions" || url.pathname === "/inference")) {
      if (!state.ready) {
        json(req, res, 503, { error: "model_not_ready", ready: false, status: "warming", detail: state.lastError });
        return;
      }
      const body = await readBody(req);
      const parsed = parseMultipart(body, req.headers["content-type"]);
      const result = await transcribe(parsed.fields, parsed.file);
      json(req, res, 200, result);
      return;
    }
    json(req, res, 404, { error: "not_found" });
  } catch (error) {
    json(req, res, error.status || 500, { error: error instanceof Error ? error.message : "asr_failed" });
  }
});

server.listen(PORT, HOST, () => {
  console.log(
    `stypeless-asr listening on http://${HOST}:${PORT} backend=${state.backend} ready=${state.ready} stub=${TEST_STUB} loadMs=${state.loadMs}`,
  );
  loadModel().catch((error) => {
    state.status = "failed";
    state.lastError = error instanceof Error ? error.message : "model load failed";
  });
});

function shutdown() {
  shuttingDown = true;
  clearTimeout(restartTimer);
  if (whisperChild) whisperChild.kill();
  server.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
