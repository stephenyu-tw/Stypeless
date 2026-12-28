#!/usr/bin/env node
/**
 * Persistent local ASR daemon.
 *
 * Loads a Whisper / whisper.cpp backend once at startup and keeps it warm.
 * When no native model is installed, a deterministic stub backend stays warm
 * so CI, unit tests, and the latency harness can still exercise the lifecycle.
 */
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { silentWav } from "./lib/silent-wav.mjs";

const PORT = Number(process.env.STYLELESS_ASR_PORT || process.env.PORT || 8178);
const HOST = process.env.STYLELESS_ASR_HOST || "127.0.0.1";
const STUB = process.env.STYLELESS_ASR_STUB === "1" || process.env.STYLELESS_ASR_STUB === "true";

const state = {
  status: "starting",
  modelWarm: false,
  backend: "none",
  model: process.env.STYLELESS_ASR_MODEL || "whisper-large-v3-turbo",
  loadMs: 0,
  lastError: null,
  requests: 0,
  warmRequests: 0,
};

function which(bin) {
  const result = spawnSync(process.platform === "win32" ? "where" : "which", [bin], { encoding: "utf8" });
  return result.status === 0 ? result.stdout.split(/\r?\n/).find(Boolean) : "";
}

function detectBackend() {
  if (STUB) return { backend: "stub", model: "stypeless-stub-asr" };
  const whisperCli = process.env.WHISPER_CPP_BIN || which("whisper-cli") || which("whisper-cpp") || which("main");
  const whisperModel = process.env.WHISPER_CPP_MODEL || "";
  if (whisperCli && whisperModel && existsSync(whisperModel)) {
    return { backend: "whisper.cpp", bin: whisperCli, model: whisperModel };
  }
  const faster = which("faster-whisper") || which("whisper");
  if (faster) return { backend: "openai-whisper", bin: faster, model: state.model };
  return { backend: "stub", model: "stypeless-stub-asr" };
}

const detected = detectBackend();
state.backend = detected.backend;
state.model = detected.model;

async function loadModel() {
  const started = Date.now();
  state.status = "warming";
  if (detected.backend === "stub") {
    await new Promise((resolve) => setTimeout(resolve, Number(process.env.STYLELESS_ASR_STUB_LOAD_MS || 15)));
  } else if (detected.backend === "whisper.cpp") {
    const probe = spawnSync(detected.bin, ["-m", detected.model, "-f", writeTempWav(), "-nt"], {
      encoding: "utf8",
      timeout: 120000,
    });
    if (probe.status !== 0) {
      state.lastError = probe.stderr || probe.stdout || "whisper.cpp warmup failed";
    }
  }
  state.loadMs = Date.now() - started;
  state.modelWarm = true;
  state.status = "warm";
}

function writeTempWav() {
  const dir = mkdtempSync(join(tmpdir(), "stypeless-asr-"));
  const file = join(dir, "warmup.wav");
  writeFileSync(file, silentWav());
  return file;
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
  if (file.bytes.length < 400) return "";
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

async function transcribe(fields, file) {
  const started = Date.now();
  state.requests += 1;
  if (state.modelWarm) state.warmRequests += 1;
  if (!state.modelWarm) await loadModel();

  let text = "";
  if (detected.backend === "whisper.cpp" && file) {
    const dir = mkdtempSync(join(tmpdir(), "stypeless-asr-"));
    const input = join(dir, file.filename || "speech.wav");
    writeFileSync(input, file.bytes);
    const result = spawnSync(detected.bin, ["-m", detected.model, "-f", input, "-nt", "-l", fields.language || "auto"], {
      encoding: "utf8",
      timeout: 120000,
    });
    text = (result.stdout || "").trim();
  } else if (detected.backend === "openai-whisper" && file) {
    const dir = mkdtempSync(join(tmpdir(), "stypeless-asr-"));
    const input = join(dir, file.filename || "speech.wav");
    writeFileSync(input, file.bytes);
    const result = spawnSync(detected.bin, [input, "--model", "turbo", "--language", fields.language || "en"], {
      encoding: "utf8",
      timeout: 180000,
    });
    text = (result.stdout || "").trim();
  } else {
    text = stubTranscript(fields, file);
  }

  return {
    text,
    language: fields.language || "auto",
    backend: state.backend,
    modelWarm: state.modelWarm,
    latencyMs: Date.now() - started,
  };
}

function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
    "access-control-allow-origin": "*",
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
      res.writeHead(204, {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "content-type,authorization",
        "access-control-allow-methods": "GET,POST,OPTIONS",
      });
      res.end();
      return;
    }
    const url = new URL(req.url || "/", `http://${HOST}:${PORT}`);
    if (req.method === "GET" && (url.pathname === "/health" || url.pathname === "/v1/health")) {
      json(res, 200, { ok: state.modelWarm, ...state });
      return;
    }
    if (req.method === "GET" && url.pathname === "/v1/models") {
      json(res, 200, {
        object: "list",
        data: [{ id: state.model, object: "model", owned_by: "stypeless", warm: state.modelWarm }],
      });
      return;
    }
    if (req.method === "POST" && url.pathname === "/warmup") {
      if (!state.modelWarm) await loadModel();
      const warm = await transcribe({ language: "en" }, { filename: "warmup.wav", bytes: silentWav({ durationMs: 400 }) });
      json(res, 200, { ok: true, ...state, warmup: warm });
      return;
    }
    if (req.method === "POST" && (url.pathname === "/v1/audio/transcriptions" || url.pathname === "/inference")) {
      const body = await readBody(req);
      const parsed = parseMultipart(body, req.headers["content-type"]);
      const result = await transcribe(parsed.fields, parsed.file);
      json(res, 200, result);
      return;
    }
    json(res, 404, { error: "not_found" });
  } catch (error) {
    json(res, 500, { error: error instanceof Error ? error.message : "asr_failed" });
  }
});

await loadModel();
server.listen(PORT, HOST, () => {
  console.log(`stypeless-asr listening on http://${HOST}:${PORT} backend=${state.backend} warm=${state.modelWarm} loadMs=${state.loadMs}`);
});

function shutdown() {
  server.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
