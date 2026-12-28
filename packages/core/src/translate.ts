import type { Lang, TextChange } from "./types";

const PHRASES: Array<{ zh: string; ja: string; en: string }> = [
  {
    zh: "我們這個 sprint 的 Qwen3-ASR 整合，知識衛星那邊的 API p95 延遲大約 800 毫秒。我們要在星期四下午三點跟 Antigravity 團隊 sync",
    ja: "このスプリントのQwen3-ASR統合について、知識衛星側のAPIのp95レイテンシはおよそ800ミリ秒です。木曜日の午後3時にAntigravityチームとsyncします。",
    en: "For this sprint's Qwen3-ASR integration, the Knowledge Satellite API p95 latency is about 800 milliseconds. We will sync with the Antigravity team on Thursday at 3pm.",
  },
  {
    zh: "下週三下午三點向田中部長報告。資料已經準備完成。",
    ja: "来週の水曜日の午後3時に田中部長にご報告いたします。資料はすでに準備できております。",
    en: "I will report to Director Tanaka next Wednesday at 3pm. The materials are already prepared.",
  },
  {
    zh: "我們應該在星期三下午三點推出儀表板，並通知設計團隊。",
    ja: "水曜日の午後3時にダッシュボードをリリースし、デザインチームに連絡すべきです。",
    en: "We should ship the dashboard on Wednesday at 3pm and ping the design team.",
  },
];

const WORDS: Array<{ zh: string; ja: string; en: string }> = [
  { zh: "會議", ja: "会議", en: "meeting" },
  { zh: "下午", ja: "午後", en: "afternoon" },
  { zh: "上午", ja: "午前", en: "morning" },
  { zh: "今天", ja: "今日", en: "today" },
  { zh: "明天", ja: "明日", en: "tomorrow" },
  { zh: "謝謝", ja: "ありがとう", en: "thank you" },
  { zh: "請", ja: "お願いします", en: "please" },
  { zh: "團隊", ja: "チーム", en: "team" },
  { zh: "延遲", ja: "レイテンシ", en: "latency" },
  { zh: "整合", ja: "統合", en: "integration" },
  { zh: "報告", ja: "報告", en: "report" },
  { zh: "資料", ja: "資料", en: "materials" },
  { zh: "星期三", ja: "水曜日", en: "Wednesday" },
  { zh: "星期四", ja: "木曜日", en: "Thursday" },
  { zh: "星期二", ja: "火曜日", en: "Tuesday" },
  { zh: "三點", ja: "3時", en: "3pm" },
];

function normalizeKey(text: string): string {
  return text.replace(/\s+/g, "").replace(/[。．.！!？?]/g, "");
}

export function translateText(
  text: string,
  source: Lang,
  target: Lang,
): { text: string; changes: TextChange[]; complete: boolean } {
  if (source === target) return { text, changes: [], complete: true };

  const key = normalizeKey(text);
  for (const phrase of PHRASES) {
    const sourceText = phrase[source === "zh-TW" ? "zh" : source];
    const sourceKey = normalizeKey(sourceText);
    if (sourceKey === key || key.includes(sourceKey.slice(0, 10)) || sourceKey.includes(key.slice(0, 10))) {
      const translated = phrase[target === "zh-TW" ? "zh" : target];
      return {
        text: translated,
        complete: true,
        changes: [{ kind: "translate", before: text, after: translated, detail: `Translated ${source} → ${target}` }],
      };
    }
  }

  let next = text;
  const sourceKey = source === "zh-TW" ? "zh" : source;
  const targetKey = target === "zh-TW" ? "zh" : target;
  for (const word of WORDS) {
    const replacement = target === "en" ? ` ${word[targetKey]} ` : word[targetKey];
    next = next.replaceAll(word[sourceKey], replacement);
  }
  if (target === "en") next = next.replace(/\s{2,}/g, " ").replace(/\s+([,.;!?])/g, "$1").trim();

  const complete = next !== text && !hasUntranslatedScript(next, target);
  return {
    text: next,
    complete,
    changes: next === text ? [] : [{ kind: "translate", before: text, after: next, detail: `Translated ${source} → ${target}` }],
  };
}

function hasUntranslatedScript(text: string, target: Lang): boolean {
  if (target === "en") return /[\u3040-\u30ff\u4e00-\u9fff]/.test(text);
  if (target === "ja") return /[\u4e00-\u9fff]/.test(text) && !/[\u3040-\u30ff]/.test(text);
  return /[\u3040-\u30ff]/.test(text);
}

export function translationSystemPrompt(source: Lang, target: Lang): string {
  return [
    "You are VoxForge, an enterprise dictation translator.",
    `Translate from ${source} to ${target}.`,
    "Preserve product names, code identifiers, and glossary terms.",
    "Use Traditional Chinese (Taiwan) when the target is zh-TW.",
    "Return only the translated text.",
  ].join(" ");
}
