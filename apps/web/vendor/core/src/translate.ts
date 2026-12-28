import type { Lang, TextChange } from "./types";

type Phrase = Record<"zh" | "ja" | "en" | "vi", string>;

const PHRASES: Phrase[] = [
  {
    zh: "我們這個 sprint 的 Qwen3-ASR 整合，知識衛星那邊的 API p95 延遲大約 800 毫秒。我們要在星期四下午三點跟 Antigravity 團隊 sync",
    ja: "このスプリントのQwen3-ASR統合について、知識衛星側のAPIのp95レイテンシはおよそ800ミリ秒です。木曜日の午後3時にAntigravityチームとsyncします。",
    en: "For this sprint's Qwen3-ASR integration, the Knowledge Satellite API p95 latency is about 800 milliseconds. We will sync with the Antigravity team on Thursday at 3pm.",
    vi: "Về việc tích hợp Qwen3-ASR trong sprint này, độ trễ p95 API phía Knowledge Satellite khoảng 800 mili giây. Chúng ta sẽ sync với team Antigravity vào thứ Năm lúc 3 giờ chiều.",
  },
  {
    zh: "下週三下午三點向田中部長報告。資料已經準備完成。",
    ja: "来週の水曜日の午後3時に田中部長にご報告いたします。資料はすでに準備できております。",
    en: "I will report to Director Tanaka next Wednesday at 3pm. The materials are already prepared.",
    vi: "Tôi sẽ báo cáo với trưởng phòng Tanaka vào 3 giờ chiều thứ Tư tuần sau. Tài liệu đã được chuẩn bị xong.",
  },
  {
    zh: "我們應該在星期三下午三點推出儀表板，並通知設計團隊。",
    ja: "水曜日の午後3時にダッシュボードをリリースし、デザインチームに連絡すべきです。",
    en: "We should ship the dashboard on Wednesday at 3pm and ping the design team.",
    vi: "Chúng ta nên ship dashboard vào thứ Tư lúc 3 giờ chiều và ping team design.",
  },
  {
    zh: "我們應該在星期四下午三點推出儀表板，並通知設計團隊。",
    ja: "木曜日の午後3時にダッシュボードをリリースし、デザインチームに連絡すべきです。",
    en: "We should ship the dashboard on Thursday at 3pm and ping the design team.",
    vi: "Chúng ta nên ship dashboard vào thứ Năm lúc 3 giờ chiều và ping team design.",
  },
];

const WORDS: Phrase[] = [
  { zh: "會議", ja: "会議", en: "meeting", vi: "cuộc họp" },
  { zh: "下午", ja: "午後", en: "afternoon", vi: "chiều" },
  { zh: "上午", ja: "午前", en: "morning", vi: "sáng" },
  { zh: "今天", ja: "今日", en: "today", vi: "hôm nay" },
  { zh: "明天", ja: "明日", en: "tomorrow", vi: "ngày mai" },
  { zh: "謝謝", ja: "ありがとう", en: "thank you", vi: "cảm ơn" },
  { zh: "請", ja: "お願いします", en: "please", vi: "vui lòng" },
  { zh: "團隊", ja: "チーム", en: "team", vi: "team" },
  { zh: "延遲", ja: "レイテンシ", en: "latency", vi: "độ trễ" },
  { zh: "整合", ja: "統合", en: "integration", vi: "tích hợp" },
  { zh: "報告", ja: "報告", en: "report", vi: "báo cáo" },
  { zh: "資料", ja: "資料", en: "materials", vi: "tài liệu" },
  { zh: "星期三", ja: "水曜日", en: "Wednesday", vi: "thứ Tư" },
  { zh: "星期四", ja: "木曜日", en: "Thursday", vi: "thứ Năm" },
  { zh: "星期二", ja: "火曜日", en: "Tuesday", vi: "thứ Ba" },
  { zh: "三點", ja: "3時", en: "3pm", vi: "3 giờ chiều" },
];

function langKey(lang: Lang): keyof Phrase {
  if (lang === "zh-TW") return "zh";
  return lang;
}

function normalizeKey(text: string): string {
  return text.replace(/\s+/g, "").replace(/[。．.！!？?]/g, "").toLocaleLowerCase("vi-VN");
}

export function translateText(
  text: string,
  source: Lang,
  target: Lang,
): { text: string; changes: TextChange[]; complete: boolean } {
  if (source === target) return { text, changes: [], complete: true };

  const key = normalizeKey(text);
  for (const phrase of PHRASES) {
    const sourceText = phrase[langKey(source)];
    const sourceKey = normalizeKey(sourceText);
    if (sourceKey === key || key.includes(sourceKey.slice(0, 10)) || sourceKey.includes(key.slice(0, 10))) {
      const translated = phrase[langKey(target)];
      return {
        text: translated,
        complete: true,
        changes: [{ kind: "translate", before: text, after: translated, detail: `Translated ${source} → ${target}` }],
      };
    }
  }

  let next = text;
  const sourceKey = langKey(source);
  const targetKey = langKey(target);
  for (const word of WORDS) {
    const replacement = target === "en" || target === "vi" ? ` ${word[targetKey]} ` : word[targetKey];
    next = next.replaceAll(word[sourceKey], replacement);
  }
  if (target === "en" || target === "vi") next = next.replace(/\s{2,}/g, " ").replace(/\s+([,.;!?])/g, "$1").trim();

  const complete = next !== text && !hasUntranslatedScript(next, target);
  return {
    text: next,
    complete,
    changes: next === text ? [] : [{ kind: "translate", before: text, after: next, detail: `Translated ${source} → ${target}` }],
  };
}

function hasUntranslatedScript(text: string, target: Lang): boolean {
  if (target === "en" || target === "vi") return /[\u3040-\u30ff\u4e00-\u9fff]/.test(text);
  if (target === "ja") return /[\u4e00-\u9fff]/.test(text) && !/[\u3040-\u30ff]/.test(text);
  return /[\u3040-\u30ff]/.test(text);
}

