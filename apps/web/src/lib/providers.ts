import {
  DEFAULT_ASR_PRESET,
  DEFAULT_LLM_PRESET,
  FALLBACK_ASR_PRESET,
  polishSystemPrompt,
  recommendLocalModels,
  specialistAsrFor,
  translationSystemPrompt,
  type InferenceMode,
  type Lang,
  type PipelineOptions,
  type SourceLang,
} from "@stypeless/core";

export type ProviderStatus = "healthy" | "degraded" | "unreachable" | "unset";

export interface ProviderProbe {
  id: string;
  name: string;
  kind: "asr" | "llm" | "cloud";
  url: string;
  status: ProviderStatus;
  latencyMs: number | null;
  detail?: string;
}

export interface ProviderHealth {
  mode: InferenceMode;
  localAsr: ProviderProbe;
  localLlm: ProviderProbe;
  cloud: ProviderProbe;
  fallbackBanner: string | null;
  recommended: ReturnType<typeof recommendLocalModels>;
}

export interface RouteResult {
  text: string;
  used: boolean;
  provider?: string;
  mode: InferenceMode;
  latencyMs: number;
}

const CLOUD_HOSTS = new Set(["api.openai.com", "api.groq.com", "api.anthropic.com"]);

export function envUrl(name: string, fallback: string, legacy?: string): string {
  return process.env[name]?.trim() || (legacy ? process.env[legacy]?.trim() : "") || fallback;
}

export function localAsrUrl(): string {
  return envUrl("LOCAL_ASR_URL", "http://127.0.0.1:8178/v1/audio/transcriptions", "VOXFORGE_LOCAL_ASR_URL");
}

export function qwenAsrUrl(): string {
  return envUrl("LOCAL_QWEN_ASR_URL", DEFAULT_ASR_PRESET.endpointHint ?? "http://127.0.0.1:8000/v1/audio/transcriptions");
}

export function ollamaUrl(): string {
  return envUrl("OLLAMA_URL", "http://127.0.0.1:11434", "VOXFORGE_OLLAMA_URL").replace(/\/$/, "");
}

export function localLlmUrl(): string {
  return envUrl("LOCAL_LLM_URL", "http://127.0.0.1:1234/v1", "VOXFORGE_LOCAL_LLM_URL").replace(/\/$/, "");
}

export function defaultLocalLlmModel(): string {
  return process.env.LOCAL_LLM_MODEL?.trim() || DEFAULT_LLM_PRESET.ollamaTag || "qwen3:8b";
}

async function probe(url: string, timeoutMs = 1200): Promise<{ ok: boolean; latencyMs: number; status: number }> {
  const started = Date.now();
  try {
    const response = await fetch(url, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(timeoutMs) });
    return { ok: response.ok || response.status === 401, latencyMs: Date.now() - started, status: response.status };
  } catch {
    return { ok: false, latencyMs: Date.now() - started, status: 0 };
  }
}

function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
}

export async function probeLocalAsr(): Promise<ProviderProbe> {
  const candidates = [
    { id: "qwen3-asr", name: DEFAULT_ASR_PRESET.name, url: qwenAsrUrl() },
    { id: "whispercpp", name: FALLBACK_ASR_PRESET.name, url: localAsrUrl() },
  ];
  for (const candidate of candidates) {
    const origin = originOf(candidate.url);
    const healthUrls = [`${origin}/health`, `${origin}/v1/models`, `${origin}/`];
    for (const healthUrl of healthUrls) {
      const result = await probe(healthUrl);
      if (!result.ok) continue;
      if (healthUrl.endsWith("/health")) {
        const warm = await fetch(healthUrl, { signal: AbortSignal.timeout(800) })
          .then((response) => response.json())
          .catch(() => null) as { modelWarm?: boolean; ok?: boolean } | null;
        if (warm && warm.modelWarm === false) continue;
      }
      return {
        id: candidate.id,
        name: candidate.name,
        kind: "asr",
        url: candidate.url,
        status: result.latencyMs > 800 ? "degraded" : "healthy",
        latencyMs: result.latencyMs,
      };
    }
  }
  return {
    id: "local-asr",
    name: "Local ASR",
    kind: "asr",
    url: qwenAsrUrl(),
    status: "unreachable",
    latencyMs: null,
    detail: "Start Qwen3-ASR or whisper.cpp, or paste a Groq key.",
  };
}

export async function probeLocalLlm(): Promise<ProviderProbe> {
  const ollama = await probe(`${ollamaUrl()}/api/tags`);
  if (ollama.ok) {
    return {
      id: "ollama",
      name: "Ollama",
      kind: "llm",
      url: ollamaUrl(),
      status: ollama.latencyMs > 800 ? "degraded" : "healthy",
      latencyMs: ollama.latencyMs,
    };
  }
  const local = await probe(`${localLlmUrl()}/models`);
  if (local.ok) {
    return {
      id: "local-llm",
      name: "OpenAI-compatible local LLM",
      kind: "llm",
      url: localLlmUrl(),
      status: local.latencyMs > 800 ? "degraded" : "healthy",
      latencyMs: local.latencyMs,
    };
  }
  return {
    id: "local-llm",
    name: "Local LLM",
    kind: "llm",
    url: ollamaUrl(),
    status: "unreachable",
    latencyMs: null,
    detail: "Start Ollama (`ollama serve`) or an LM Studio / llama.cpp server.",
  };
}

export function cloudKeyState(): { groq: boolean; openai: boolean; anthropic: boolean } {
  return {
    groq: Boolean(process.env.GROQ_API_KEY?.trim()),
    openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
    anthropic: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
  };
}

let healthCache: { at: number; ramGb: number; value: ProviderHealth } | null = null;

export async function getCachedProviderHealth(ramGb = 16, ttlMs = 8000): Promise<ProviderHealth> {
  if (healthCache && healthCache.ramGb === ramGb && Date.now() - healthCache.at < ttlMs) {
    return healthCache.value;
  }
  const value = await getProviderHealth(ramGb);
  healthCache = { at: Date.now(), ramGb, value };
  return value;
}

export async function getProviderHealth(ramGb = 16): Promise<ProviderHealth> {
  const [localAsr, localLlm] = await Promise.all([probeLocalAsr(), probeLocalLlm()]);
  const keys = cloudKeyState();
  const cloudReady = keys.groq || keys.openai || keys.anthropic;
  const localReady = localAsr.status !== "unreachable" || localLlm.status !== "unreachable";
  const mode: InferenceMode = localReady ? "local-free" : cloudReady ? "cloud-turbo" : "rules";
  return {
    mode,
    localAsr,
    localLlm,
    cloud: {
      id: "cloud",
      name: keys.groq ? "Groq Turbo" : keys.openai ? "OpenAI" : keys.anthropic ? "Anthropic" : "Cloud Turbo",
      kind: "cloud",
      url: keys.groq ? "https://api.groq.com" : keys.openai ? "https://api.openai.com" : "https://api.anthropic.com",
      status: cloudReady ? "healthy" : "unset",
      latencyMs: null,
    },
    fallbackBanner:
      mode === "rules"
        ? "No local ASR/LLM server is running and no cloud key is set. Stypeless is using the built-in rule engine. Run scripts/setup-local.sh (or setup-local.ps1) or paste a Groq key."
        : null,
    recommended: recommendLocalModels(ramGb),
  };
}

export async function transcribeAudio(
  audio: Blob,
  language: SourceLang = "auto",
  mode: InferenceMode | "auto" = "auto",
): Promise<{ text: string; provider: string; mode: InferenceMode; latencyMs: number; modelWarm: boolean }> {
  const started = Date.now();
  const lang = language === "auto" ? "auto" : language;
  const specialist = language !== "auto" ? specialistAsrFor(language) : undefined;

  if (mode !== "cloud-turbo") {
    const localTargets: string[] = [];
    if (specialist?.endpointHint && (await endpointReady(specialist.endpointHint))) {
      localTargets.push(specialist.endpointHint);
    }
    localTargets.push(qwenAsrUrl(), localAsrUrl());
    for (const endpoint of localTargets) {
      const local = await transcribeLocal(endpoint, audio, lang);
      if (local.ok) {
        return {
          text: local.text,
          provider: endpoint.includes("8178") ? "whisper.cpp" : "local-asr",
          mode: "local-free",
          latencyMs: Date.now() - started,
          modelWarm: true,
        };
      }
    }
  }

  const groq = process.env.GROQ_API_KEY?.trim();
  if (groq && mode !== "local-free") {
    const groqResult = await postTranscription("https://api.groq.com/openai/v1/audio/transcriptions", audio, lang === "auto" ? undefined : lang, groq, "whisper-large-v3-turbo");
    if (groqResult.ok) return { text: groqResult.text, provider: "groq", mode: "cloud-turbo", latencyMs: Date.now() - started, modelWarm: true };
  }
  const openai = process.env.OPENAI_API_KEY?.trim();
  if (openai && mode !== "local-free") {
    const openaiResult = await postTranscription("https://api.openai.com/v1/audio/transcriptions", audio, lang === "auto" ? undefined : lang, openai, "whisper-1");
    if (openaiResult.ok) return { text: openaiResult.text, provider: "openai", mode: "cloud-turbo", latencyMs: Date.now() - started, modelWarm: true };
  }

  return { text: "", provider: "none", mode: "rules", latencyMs: Date.now() - started, modelWarm: false };
}

async function endpointReady(endpoint: string): Promise<boolean> {
  const origin = originOf(endpoint);
  for (const healthUrl of [`${origin}/health`, `${origin}/v1/models`]) {
    const result = await probe(healthUrl, 350);
    if (result.ok) return true;
  }
  return false;
}

function whisperLanguage(language?: string): string {
  if (!language || language === "auto") return "auto";
  return language === "zh-TW" ? "zh" : language;
}

async function transcribeLocal(endpoint: string, audio: Blob, language?: string): Promise<{ ok: boolean; text: string }> {
  const origin = originOf(endpoint);
  if (endpoint.includes("8178") || process.env.LOCAL_ASR_PROTOCOL === "whisper-cpp") {
    const whisper = await postWhisperInference(`${origin}/inference`, audio, language);
    if (whisper.ok) return whisper;
  }
  const model = endpoint.includes("8000")
    ? process.env.LOCAL_QWEN_ASR_MODEL?.trim() || "Qwen3-ASR-1.7B"
    : process.env.LOCAL_ASR_MODEL?.trim() || "whisper-large-v3-turbo";
  return postTranscription(endpoint, audio, language === "auto" ? undefined : language, undefined, model, 60000);
}

async function postWhisperInference(endpoint: string, audio: Blob, language?: string): Promise<{ ok: boolean; text: string }> {
  try {
    const form = new FormData();
    form.set("file", audio, audio.type.includes("wav") ? "speech.wav" : "speech.webm");
    form.set("language", whisperLanguage(language));
    form.set("response_format", "json");
    form.set("temperature", "0");
    const response = await fetch(endpoint, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok) return { ok: false, text: "" };
    const data = (await response.json().catch(() => null)) as { text?: string } | null;
    return { ok: true, text: data?.text?.trim() ?? "" };
  } catch {
    return { ok: false, text: "" };
  }
}

async function postTranscription(
  endpoint: string,
  audio: Blob,
  language?: string,
  apiKey?: string,
  model = "whisper-1",
  timeoutMs = 20000,
): Promise<{ ok: boolean; text: string }> {
  try {
    const form = new FormData();
    const filename = audio.type.includes("wav") ? "speech.wav" : audio.type.includes("mpeg") ? "speech.mp3" : "speech.webm";
    form.set("file", audio, filename);
    form.set("model", model);
    form.set("response_format", "json");
    if (language) form.set("language", language === "zh-TW" ? "zh" : language);
    else form.set("language", "auto");
    const headers: Record<string, string> = {};
    if (apiKey) headers.authorization = `Bearer ${apiKey}`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: form,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return { ok: false, text: "" };
    const data = (await response.json().catch(() => null)) as { text?: string } | null;
    return { ok: true, text: data?.text?.trim() ?? "" };
  } catch {
    return { ok: false, text: "" };
  }
}

export const DEFAULT_LLM_POLISH_TIMEOUT_MS = 3000;

export function clampPolishTimeoutMs(value: unknown, fallback = DEFAULT_LLM_POLISH_TIMEOUT_MS): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return fallback;
  return Math.min(8000, Math.max(1500, Math.round(numeric)));
}

export async function routePolish(
  text: string,
  options: PipelineOptions & { glossaryHints: string; localOnly: boolean; mode?: InferenceMode | "auto"; timeoutMs?: number },
): Promise<RouteResult> {
  const started = Date.now();
  const requested = options.mode ?? "auto";
  const timeoutMs = clampPolishTimeoutMs(options.timeoutMs ?? process.env.LLM_POLISH_TIMEOUT_MS ?? DEFAULT_LLM_POLISH_TIMEOUT_MS);
  const fallback: RouteResult = { text, used: false, provider: "rules", mode: "rules", latencyMs: 0 };

  const work = (async (): Promise<RouteResult> => {
    const remaining = () => Math.max(250, timeoutMs - (Date.now() - started));
    if (requested !== "cloud-turbo") {
      const ollama = await chatOllama(text, { ...options, timeoutMs: remaining() });
      if (ollama) return { text: ollama, used: true, provider: "ollama", mode: "local-free", latencyMs: Date.now() - started };
      if (Date.now() - started >= timeoutMs) return { ...fallback, latencyMs: Date.now() - started };
      const local = await chatOpenAiCompat(`${localLlmUrl()}/chat/completions`, "", defaultLocalLlmModel(), text, { ...options, timeoutMs: remaining() }, true);
      if (local) return { text: local, used: true, provider: "local-llm", mode: "local-free", latencyMs: Date.now() - started };
    }

    if (!options.localOnly && requested !== "local-free") {
      const groq = process.env.GROQ_API_KEY?.trim();
      if (groq) {
        const polished = await chatOpenAiCompat(
          "https://api.groq.com/openai/v1/chat/completions",
          groq,
          process.env.GROQ_LLM_MODEL?.trim() || "llama-3.1-8b-instant",
          text,
          { ...options, timeoutMs: remaining() },
        );
        if (polished) return { text: polished, used: true, provider: "groq", mode: "cloud-turbo", latencyMs: Date.now() - started };
      }
      const openai = process.env.OPENAI_API_KEY?.trim();
      if (openai) {
        const polished = await chatOpenAiCompat("https://api.openai.com/v1/chat/completions", openai, "gpt-4o-mini", text, { ...options, timeoutMs: remaining() });
        if (polished) return { text: polished, used: true, provider: "openai", mode: "cloud-turbo", latencyMs: Date.now() - started };
      }
      const anthropic = process.env.ANTHROPIC_API_KEY?.trim();
      if (anthropic) {
        const polished = await anthropicChat(anthropic, text, { ...options, timeoutMs: remaining() });
        if (polished) return { text: polished, used: true, provider: "anthropic", mode: "cloud-turbo", latencyMs: Date.now() - started };
      }
    }

    return { text, used: false, provider: "rules", mode: "rules", latencyMs: Date.now() - started };
  })();

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<RouteResult>((resolve) => {
        timer = setTimeout(() => resolve({ ...fallback, latencyMs: Date.now() - started }), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isCjkChar(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (
    (code >= 0x3000 && code <= 0x30ff) ||
    (code >= 0x3400 && code <= 0x9fff) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xff00 && code <= 0xffef)
  );
}

function joinLlmChunks(parts: string[]): string {
  return parts.reduce((left, right) => {
    if (!left) return right;
    if (!right) return left;
    if (/\s$/.test(left) || /^\s/.test(right)) return `${left}${right}`;
    if (isCjkChar(left[left.length - 1] ?? "") && isCjkChar(right[0] ?? "")) return `${left}${right}`;
    return `${left} ${right}`;
  }, "");
}

function chunkForLlm(text: string, size = 2500): string[] {
  if (text.length <= size) return [text];
  const chunks: string[] = [];
  let rest = text;
  while (rest.length) {
    if (rest.length <= size) {
      chunks.push(rest);
      break;
    }
    const window = rest.slice(0, size);
    const splitAt = Math.max(window.lastIndexOf("\n"), window.lastIndexOf("。"), window.lastIndexOf(". "), window.lastIndexOf(" "));
    const take = splitAt > size * 0.5 ? splitAt + 1 : size;
    chunks.push(rest.slice(0, take));
    rest = rest.slice(take);
  }
  return chunks;
}

async function chatOllama(
  text: string,
  options: PipelineOptions & { glossaryHints: string; timeoutMs?: number },
): Promise<string | null> {
  const parts = chunkForLlm(text);
  const outputs: string[] = [];
  let used = false;
  for (const part of parts) {
    const polished = await chatOllamaOnce(part, options);
    if (polished) used = true;
    outputs.push(polished || part);
  }
  return used ? joinLlmChunks(outputs) : null;
}

async function chatOllamaOnce(
  text: string,
  options: PipelineOptions & { glossaryHints: string; timeoutMs?: number },
): Promise<string | null> {
  try {
    const response = await fetch(`${ollamaUrl()}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: defaultLocalLlmModel(),
        stream: false,
        keep_alive: "60m",
        think: false,
        options: {
          temperature: 0.1,
          num_predict: Math.min(4096, Math.max(128, Math.ceil(text.length * 2))),
        },
        messages: [
          { role: "system", content: systemFor(options) },
          { role: "user", content: text },
        ],
      }),
      signal: AbortSignal.timeout(clampPolishTimeoutMs(options.timeoutMs)),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { message?: { content?: string } };
    return data.message?.content?.trim() || null;
  } catch {
    return null;
  }
}

async function chatOpenAiCompat(
  endpoint: string,
  apiKey: string,
  model: string,
  text: string,
  options: PipelineOptions & { glossaryHints: string; timeoutMs?: number },
  allowLocal = false,
): Promise<string | null> {
  try {
    const host = new URL(endpoint).hostname;
    if (!allowLocal && !CLOUD_HOSTS.has(host)) return null;
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (apiKey) headers.authorization = `Bearer ${apiKey}`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        temperature: 0.1,
        messages: [
          { role: "system", content: systemFor(options) },
          { role: "user", content: text },
        ],
      }),
      signal: AbortSignal.timeout(clampPolishTimeoutMs(options.timeoutMs, allowLocal ? 3000 : 3000)),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  }
}

async function anthropicChat(
  apiKey: string,
  text: string,
  options: PipelineOptions & { glossaryHints: string; timeoutMs?: number },
): Promise<string | null> {
  const parts = chunkForLlm(text);
  const outputs: string[] = [];
  let used = false;
  for (const part of parts) {
    const polished = await anthropicChatOnce(apiKey, part, options);
    if (polished) used = true;
    outputs.push(polished || part);
  }
  return used ? joinLlmChunks(outputs) : null;
}

async function anthropicChatOnce(
  apiKey: string,
  text: string,
  options: PipelineOptions & { glossaryHints: string; timeoutMs?: number },
): Promise<string | null> {
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-3-5-haiku-latest",
        max_tokens: Math.min(4096, Math.max(1200, Math.ceil(text.length * 2))),
        system: systemFor(options),
        messages: [{ role: "user", content: text }],
      }),
      signal: AbortSignal.timeout(clampPolishTimeoutMs(options.timeoutMs)),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { content?: Array<{ text?: string }> };
    return data.content?.[0]?.text?.trim() || null;
  } catch {
    return null;
  }
}

function systemFor(options: PipelineOptions & { glossaryHints: string }): string {
  const translating = Boolean(options.translate && options.targetLang && options.sourceLang && options.targetLang !== options.sourceLang);
  if (translating) {
    return translationSystemPrompt((options.sourceLang === "auto" ? "zh-TW" : options.sourceLang) as Lang, options.targetLang as Lang);
  }
  return polishSystemPrompt(options, options.glossaryHints);
}
