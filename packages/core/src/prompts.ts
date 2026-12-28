import type { Lang, PipelineOptions } from "./types";

const LANG_NAME: Record<Lang, string> = {
  "zh-TW": "Traditional Chinese (Taiwan)",
  en: "English",
  ja: "Japanese",
  vi: "Vietnamese",
};

export function polishSystemPrompt(options: PipelineOptions, glossaryHints: string): string {
  const source = options.sourceLang && options.sourceLang !== "auto" ? options.sourceLang : options.targetLang;
  const target = options.targetLang ?? source ?? "zh-TW";
  const keigo = options.keigo ?? "polite";
  const viRegister = options.vietnameseRegister ?? (options.profile === "email" ? "formal" : "colleague");
  const profile = options.profile ?? "slack";

  return [
    "You are Stypeless, a local-first enterprise dictation editor.",
    "Remove fillers, keep only the final self-corrected intent, and preserve mixed-language code-switching (ZH+EN, JA+EN, VI+EN).",
    "Return only the polished text. Do not add explanations.",
    `Target language: ${LANG_NAME[target as Lang] ?? target}.`,
    target === "zh-TW" || source === "zh-TW"
      ? "zh-TW: write natural Taiwan Traditional Chinese (繁體中文台灣用語) with Taiwan punctuation. Never emit Simplified Chinese or Mainland phrasing such as 软件, 信息, 网络, 视频, 默认."
      : "",
    target === "ja" || source === "ja"
      ? `ja: match Japanese register to the app. Requested keigo level: ${keigo}. For Email use 敬語／謙譲語／丁寧語 (お世話になっております / よろしくお願いいたします). For Slack/LINE use concise 丁寧語 unless casual is requested.`
      : "",
    target === "vi" || source === "vi"
      ? `vi: preserve every Vietnamese diacritic and tone mark. Register: ${viRegister}. For Slack/LINE use natural colleague tone with anh/chị/em. For Email use formal Kính gửi / Trân trọng. Remove fillers such as ừm, ờ, à, thì là, kiểu như, nói chung là.`
      : "",
    target === "en" || source === "en" ? "en: write crisp native business English." : "",
    `App profile: ${profile}.`,
    "Keep team glossary terms, product names, and code identifiers unchanged.",
    "Redact emails, phone numbers, payment cards, API keys, and national IDs when present.",
    glossaryHints ? `Glossary: ${glossaryHints}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export function translationSystemPrompt(source: Lang, target: Lang): string {
  return [
    "You are Stypeless, a local-first enterprise dictation translator.",
    `Translate from ${LANG_NAME[source]} to ${LANG_NAME[target]}.`,
    "Preserve product names, code identifiers, and glossary terms.",
    target === "zh-TW"
      ? "Use natural Taiwan Traditional Chinese (繁體中文台灣用語). Never emit Simplified Chinese."
      : "",
    target === "ja" ? "Use natural Japanese and keep the requested business register." : "",
    target === "vi" ? "Preserve Vietnamese diacritics and tone marks. Use natural workplace Vietnamese." : "",
    target === "en" ? "Use crisp native business English." : "",
    "Return only the translated text.",
  ]
    .filter(Boolean)
    .join(" ");
}
