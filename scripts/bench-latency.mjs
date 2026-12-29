#!/usr/bin/env node
/**
 * Reproducible cold vs warm latency harness for local ASR + 4-language polish.
 *
 *   npm run bench
 *   npm run bench -- --langs zh-TW,en,ja,vi --rounds 3
 *
 * Starts the stub/warm ASR daemon when nothing is listening on LOCAL_ASR_URL.
 */
import { spawn } from "node:child_process";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { silentWav } from "./lib/silent-wav.mjs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const langs = String(arg("--langs", "zh-TW,en,ja,vi")).split(",").map((item) => item.trim()).filter(Boolean);
const rounds = Number(arg("--rounds", "2"));
const modes = String(arg("--modes", "cold,warm,streaming")).split(",").map((item) => item.trim()).filter(Boolean);
const asrUrl = process.env.LOCAL_ASR_URL || "http://127.0.0.1:8178/v1/audio/transcriptions";
const asrOrigin = new URL(asrUrl).origin;

const SAMPLES = {
  "zh-TW": "嗯那個就是會議改到星期三下午三點",
  en: "um ship the dashboard on thursday",
  ja: "えーとあの水曜日の午後三時に報告します",
  vi: "ừm thì là họp với team design vào thứ Năm",
};

async function probe(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(800) });
    if (!response.ok) return false;
    const body = await response.json().catch(() => ({}));
    return body.ready !== false;
  } catch {
    return false;
  }
}

async function ensureAsr() {
  if (await probe(`${asrOrigin}/health`) || await probe(`${asrOrigin}/v1/models`)) {
    return { started: false, child: null };
  }
  const child = spawn(process.execPath, [resolve(root, "scripts/local-asr-server.mjs")], {
    env: { ...process.env, STYPELESS_TEST_STUB: process.env.STYPELESS_TEST_STUB || "1", STYLELESS_ASR_PORT: String(new URL(asrUrl).port || 8178) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const started = Date.now();
  while (Date.now() - started < 10000) {
    if (await probe(`${asrOrigin}/health`)) return { started: true, child };
    await delay(100);
  }
  child.kill();
  throw new Error("local ASR daemon did not become ready");
}

async function transcribe(language) {
  const form = new FormData();
  form.set("file", new Blob([silentWav({ durationMs: 600 })], { type: "audio/wav" }), "bench.wav");
  form.set("language", language === "zh-TW" ? "zh" : language);
  form.set("model", "whisper-1");
  const t0 = performance.now();
  const response = await fetch(asrUrl, { method: "POST", body: form, signal: AbortSignal.timeout(60000) });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, text: data.text || "", asrMs: Math.round(performance.now() - t0), modelWarm: Boolean(data.modelWarm) };
}

async function polish(language) {
  const core = await import(resolve(root, "packages/core/dist/index.js")).catch(() => null);
  const runPipeline = core?.runPipeline;
  const t0 = performance.now();
  if (runPipeline) {
    runPipeline(SAMPLES[language] || SAMPLES.en, { sourceLang: language, targetLang: language, profile: "slack" });
  }
  return Math.round(performance.now() - t0);
}

async function ollamaWarm() {
  const url = (process.env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
  const t0 = performance.now();
  try {
    const response = await fetch(`${url}/api/generate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: process.env.LOCAL_LLM_MODEL || "qwen3:8b", prompt: " ", stream: false, keep_alive: "60m" }),
      signal: AbortSignal.timeout(4000),
    });
    return { ok: response.ok, llmMs: Math.round(performance.now() - t0) };
  } catch {
    return { ok: false, llmMs: Math.round(performance.now() - t0) };
  }
}

const asr = await ensureAsr();
const report = {
  generatedAt: new Date().toISOString(),
  asrUrl,
  startedDaemon: asr.started,
  stub: process.env.STYPELESS_TEST_STUB === "1" || asr.started,
  note: process.env.STYPELESS_TEST_STUB === "1" || asr.started ? "STUB MODE: transcripts are synthetic and not a real ASR measurement." : undefined,
  langs: {},
};

for (const language of langs) {
  const llm = await ollamaWarm();
  const pipelineMs = await polish(language);
  const languageReport = { modes: {}, llmMs: llm.llmMs, llmWarm: llm.ok, pipelineMs };
  if (modes.includes("cold")) {
    const cold = await transcribe(language);
    languageReport.modes.cold = { modelWarm: cold.modelWarm, asrMs: cold.asrMs, text: cold.text };
  }
  if (modes.includes("warm")) {
    const warmRuns = [];
    for (let i = 0; i < rounds; i += 1) warmRuns.push(await transcribe(language));
    const warmAsr = warmRuns.map((item) => item.asrMs);
    languageReport.modes.warm = {
      modelWarm: warmRuns.every((item) => item.modelWarm),
      asrMs: warmAsr,
      avgAsrMs: Math.round(warmAsr.reduce((sum, value) => sum + value, 0) / Math.max(1, warmAsr.length)),
    };
  }
  if (modes.includes("streaming")) {
    const first = await transcribe(language);
    const tail = await transcribe(language);
    languageReport.modes.streaming = {
      modelWarm: first.modelWarm && tail.modelWarm,
      chunkAsrMs: first.asrMs,
      tailAsrMs: tail.asrMs,
      totalStopToPasteMs: tail.asrMs + llm.llmMs + pipelineMs,
    };
  }
  const warmAsrMs = languageReport.modes.warm?.avgAsrMs ?? languageReport.modes.cold?.asrMs ?? 0;
  languageReport.telemetry = {
    modelWarm: Boolean(languageReport.modes.warm?.modelWarm ?? languageReport.modes.cold?.modelWarm),
    audioFinalizeMs: 0,
    asrMs: warmAsrMs,
    llmMs: llm.llmMs,
    pasteMs: 0,
    totalStopToPasteMs: warmAsrMs + llm.llmMs + pipelineMs,
  };
  report.langs[language] = languageReport;
}
report.matrix = {
  languages: langs,
  modes,
  rounds,
  note: "Linux/stub numbers are harness checks only. Apple Silicon stop-to-paste SLOs must be measured on a Mac.",
};

console.log(JSON.stringify(report, null, 2));
if (asr.child) asr.child.kill();
