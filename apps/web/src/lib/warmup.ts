import { defaultLocalLlmModel, localAsrUrl, ollamaUrl, qwenAsrUrl } from "./providers";

export type WarmStatus = "cold" | "warming" | "warm" | "degraded" | "unreachable";

export interface WarmupSnapshot {
  asr: WarmStatus;
  llm: WarmStatus;
  modelWarm: boolean;
  asrLoadMs: number | null;
  llmLoadMs: number | null;
  detail: string;
  updatedAt: number;
}

const silentWav = (() => {
  const sampleRate = 16000;
  const samples = 3200;
  const dataSize = samples * 2;
  const buffer = new Uint8Array(44 + dataSize);
  const view = new DataView(buffer.buffer);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) buffer[offset + i] = text.charCodeAt(i);
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, dataSize, true);
  return buffer;
})();

let snapshot: WarmupSnapshot = {
  asr: "cold",
  llm: "cold",
  modelWarm: false,
  asrLoadMs: null,
  llmLoadMs: null,
  detail: "Local models have not been warmed yet.",
  updatedAt: Date.now(),
};

let inflight: Promise<WarmupSnapshot> | null = null;

export function getWarmupSnapshot(): WarmupSnapshot {
  return { ...snapshot };
}

export function resetWarmupSnapshot(): void {
  snapshot = {
    asr: "cold",
    llm: "cold",
    modelWarm: false,
    asrLoadMs: null,
    llmLoadMs: null,
    detail: "Local models have not been warmed yet.",
    updatedAt: Date.now(),
  };
  inflight = null;
}

function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
}

async function warmAsr(): Promise<{ status: WarmStatus; loadMs: number | null; detail: string }> {
  const started = Date.now();
  const endpoints = [qwenAsrUrl(), localAsrUrl()];
  for (const endpoint of endpoints) {
    try {
      const origin = originOf(endpoint);
      await fetch(`${origin}/warmup`, { method: "POST", signal: AbortSignal.timeout(20000) }).catch(() => undefined);
      const form = new FormData();
      form.set("file", new Blob([silentWav], { type: "audio/wav" }), "warmup.wav");
      form.set("model", "whisper-1");
      form.set("language", "en");
      const response = await fetch(endpoint, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(30000),
      });
      if (response.ok || response.status === 400) {
        return { status: "warm", loadMs: Date.now() - started, detail: `ASR warm at ${endpoint}` };
      }
    } catch {
      // try the next local ASR endpoint
    }
  }
  return { status: "unreachable", loadMs: Date.now() - started, detail: "No local ASR server responded to warmup." };
}

async function warmLlm(): Promise<{ status: WarmStatus; loadMs: number | null; detail: string }> {
  const started = Date.now();
  try {
    const response = await fetch(`${ollamaUrl()}/api/generate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: defaultLocalLlmModel(),
        prompt: " ",
        stream: false,
        keep_alive: "60m",
      }),
      signal: AbortSignal.timeout(30000),
    });
    if (response.ok) {
      return { status: "warm", loadMs: Date.now() - started, detail: "Ollama keep_alive warmup succeeded." };
    }
  } catch {
    // fall through
  }
  return { status: "unreachable", loadMs: Date.now() - started, detail: "Ollama did not accept a keep_alive warmup." };
}

export async function warmupLocalModels(force = false): Promise<WarmupSnapshot> {
  if (!force && snapshot.modelWarm && snapshot.asr === "warm") return getWarmupSnapshot();
  if (inflight) return inflight;
  snapshot = { ...snapshot, asr: "warming", llm: "warming", detail: "Warming local ASR and LLM…", updatedAt: Date.now() };
  inflight = (async () => {
    const [asr, llm] = await Promise.all([warmAsr(), warmLlm()]);
    snapshot = {
      asr: asr.status,
      llm: llm.status,
      modelWarm: asr.status === "warm",
      asrLoadMs: asr.loadMs,
      llmLoadMs: llm.loadMs,
      detail: `${asr.detail} ${llm.detail}`.trim(),
      updatedAt: Date.now(),
    };
    inflight = null;
    return getWarmupSnapshot();
  })();
  return inflight;
}
