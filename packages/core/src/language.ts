import type { Lang, SourceLang } from "./types";

const HIRAGANA = /[\u3040-\u309f]/;
const KATAKANA = /[\u30a0-\u30ff]/;
const HAN = /[\u4e00-\u9fff]/;
const LATIN = /[A-Za-z]/;
const VI_DIACRITIC =
  /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ]/;
const VI_WORDS =
  /\b(?:không|được|những|người|chúng|tôi|mình|anh|chị|em|của|và|là|cho|với|này|đã|sẽ|đang|rất|cũng|như|thì|ừm|ờ|nhầm)\b/i;

export function detectLanguage(text: string, hint: SourceLang = "auto"): Lang {
  if (hint !== "auto") return hint;
  const sample = text.normalize("NFC").trim();
  if (!sample) return "zh-TW";

  let ja = 0;
  let han = 0;
  let latin = 0;
  let vi = 0;
  for (const ch of sample) {
    if (HIRAGANA.test(ch) || KATAKANA.test(ch)) ja += 2;
    else if (HAN.test(ch)) han += 1;
    else if (VI_DIACRITIC.test(ch)) {
      vi += 2;
      latin += 1;
    } else if (LATIN.test(ch)) latin += 1;
  }

  if (ja >= 2 && ja >= han * 0.15) return "ja";
  if (vi >= 2 || (vi > 0 && vi * 2 >= latin * 0.08) || (latin > 0 && VI_WORDS.test(sample) && han === 0 && ja === 0)) {
    return "vi";
  }
  if (han >= 2 || (han > 0 && han * 3 >= latin)) return "zh-TW";
  if (latin > 0) return "en";
  if (han > 0) return "zh-TW";
  return "en";
}

export function countWords(text: string, lang: Lang): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  if (lang === "en" || lang === "vi") {
    return trimmed.split(/\s+/).filter(Boolean).length;
  }
  const latinWords = trimmed.match(/[A-Za-z0-9][A-Za-z0-9+._-]*/g)?.length ?? 0;
  const cjk = trimmed.replace(/[A-Za-z0-9\s\p{P}\p{S}]/gu, "");
  return latinWords + cjk.length;
}

export function estimateTiming(words: number): {
  estimatedSpeakSeconds: number;
  estimatedTypeSeconds: number;
  timeSavedSeconds: number;
} {
  const speakWpm = 150;
  const typeWpm = 40;
  const estimatedSpeakSeconds = Math.max(1, Math.round((words / speakWpm) * 60));
  const estimatedTypeSeconds = Math.max(1, Math.round((words / typeWpm) * 60));
  return {
    estimatedSpeakSeconds,
    estimatedTypeSeconds,
    timeSavedSeconds: Math.max(0, estimatedTypeSeconds - estimatedSpeakSeconds),
  };
}

export function speechLocale(lang: SourceLang, uiFallback: Lang = "zh-TW"): string {
  const resolved = lang === "auto" ? uiFallback : lang;
  if (resolved === "ja") return "ja-JP";
  if (resolved === "en") return "en-US";
  if (resolved === "vi") return "vi-VN";
  return "zh-TW";
}

export const LANG_LABELS: Record<Lang, string> = {
  "zh-TW": "繁體中文",
  en: "English",
  ja: "日本語",
  vi: "Tiếng Việt",
};

export const LANG_BADGES: Record<Lang, string> = {
  "zh-TW": "ZH",
  en: "EN",
  ja: "JA",
  vi: "VI",
};
