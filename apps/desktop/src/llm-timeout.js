const DEFAULT_LLM_TIMEOUT_MS = 3000;
const MIN_LLM_TIMEOUT_MS = 1500;
const MAX_LLM_TIMEOUT_MS = 8000;

function clampLlmTimeoutMs(value, fallback = DEFAULT_LLM_TIMEOUT_MS) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return fallback;
  return Math.min(MAX_LLM_TIMEOUT_MS, Math.max(MIN_LLM_TIMEOUT_MS, Math.round(numeric)));
}

async function withTimeout(promise, timeoutMs, onTimeout) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ timedOut: true }), timeoutMs);
  });
  try {
    const settled = Promise.resolve(promise).then((value) => ({ timedOut: false, value }));
    settled.catch(() => undefined);
    const result = await Promise.race([settled, timeout]);
    if (result.timedOut) return typeof onTimeout === "function" ? onTimeout() : { timedOut: true };
    return result.value;
  } finally {
    clearTimeout(timer);
  }
}

async function polishWithFallback({ rulesText, polish, timeoutMs }) {
  const fallback = String(rulesText || "");
  const limit = clampLlmTimeoutMs(timeoutMs);
  try {
    const result = await withTimeout(Promise.resolve().then(polish), limit, () => ({
      timedOut: true,
      text: fallback,
      used: false,
      provider: "rules",
    }));
    if (result?.timedOut) {
      return { text: fallback, used: false, provider: "rules", timedOut: true, llmMs: limit };
    }
    const text = String(result?.text || result?.polished || fallback);
    return {
      text: text || fallback,
      used: Boolean(result?.used ?? result?.llmUsed),
      provider: result?.provider || (result?.used || result?.llmUsed ? "llm" : "rules"),
      timedOut: false,
      llmMs: Number(result?.llmMs || result?.telemetry?.llmMs || 0),
      data: result,
    };
  } catch {
    return { text: fallback, used: false, provider: "rules", timedOut: false, error: true, llmMs: 0 };
  }
}

module.exports = {
  DEFAULT_LLM_TIMEOUT_MS,
  MIN_LLM_TIMEOUT_MS,
  MAX_LLM_TIMEOUT_MS,
  clampLlmTimeoutMs,
  withTimeout,
  polishWithFallback,
};
