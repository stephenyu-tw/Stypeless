import { polishSystemPrompt, redactPii, translationSystemPrompt, type Lang, type PipelineOptions } from "@voxforge/core";

const ALLOWED_CLOUD = new Set(["api.openai.com", "api.groq.com", "api.anthropic.com"]);

export async function maybeLlmPolish(
  text: string,
  options: PipelineOptions & { glossaryHints: string; localOnly: boolean },
): Promise<{ text: string; used: boolean; provider?: string }> {
  if (options.localOnly) return { text, used: false };
  const redacted = redactPii(text).text;
  const openai = process.env.OPENAI_API_KEY?.trim();
  const groq = process.env.GROQ_API_KEY?.trim();
  const anthropic = process.env.ANTHROPIC_API_KEY?.trim();
  if (openai) {
    const polished = await chat("https://api.openai.com/v1/chat/completions", openai, "gpt-4o-mini", redacted, options);
    if (polished) return { text: polished, used: true, provider: "openai" };
  }
  if (groq) {
    const polished = await chat("https://api.groq.com/openai/v1/chat/completions", groq, "llama-3.1-8b-instant", redacted, options);
    if (polished) return { text: polished, used: true, provider: "groq" };
  }
  if (anthropic) {
    const polished = await anthropicChat(anthropic, redacted, options);
    if (polished) return { text: polished, used: true, provider: "anthropic" };
  }
  return { text, used: false };
}

async function anthropicChat(
  apiKey: string,
  text: string,
  options: PipelineOptions & { glossaryHints: string },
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
        max_tokens: 1200,
        system: polishSystemPrompt(options, options.glossaryHints),
        messages: [{ role: "user", content: text.slice(0, 8000) }],
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { content?: Array<{ text?: string }> };
    return data.content?.[0]?.text?.trim() || null;
  } catch {
    return null;
  }
}

async function chat(
  endpoint: string,
  apiKey: string,
  model: string,
  text: string,
  options: PipelineOptions & { glossaryHints: string },
): Promise<string | null> {
  const host = new URL(endpoint).hostname;
  if (!ALLOWED_CLOUD.has(host)) return null;
  const translating = Boolean(options.translate && options.targetLang && options.sourceLang && options.targetLang !== options.sourceLang);
  const system = translating
    ? translationSystemPrompt((options.sourceLang === "auto" ? "zh-TW" : options.sourceLang) as Lang, options.targetLang as Lang)
    : polishSystemPrompt(options, options.glossaryHints);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        messages: [
          { role: "system", content: system },
          { role: "user", content: text.slice(0, 8000) },
        ],
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  }
}
