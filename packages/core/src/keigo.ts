import type { KeigoLevel, TextChange } from "./types";

const TO_POLITE: Array<[RegExp, string]> = [
  [/だよ/g, "です"],
  [/だね/g, "ですね"],
  [/だ。/g, "です。"],
  [/である/g, "です"],
  [/するよ/g, "します"],
  [/してる/g, "しています"],
  [/わかった/g, "分かりました"],
  [/了解/g, "承知しました"],
  [/ごめん/g, "すみません"],
];

const TO_BUSINESS: Array<[RegExp, string]> = [
  [/(?<!いた)します/g, "いたします"],
  [/(?<!いた)しました/g, "いたしました"],
  [/です。/g, "でございます。"],
  [/あります/g, "ございます"],
  [/わかりました/g, "承知いたしました"],
  [/分かりました/g, "承知いたしました"],
  [/すみません/g, "申し訳ございません"],
  [/お願いします/g, "お願いいたします"],
  [/ください/g, "いただけますと幸いです"],
  [/ご報告させていただきたく存じます/g, "ご報告いたします"],
  [/報告します/g, "ご報告いたします"],
  [/ご報告します/g, "ご報告いたします"],
  [/もう準備できております/g, "すでに準備できております"],
  [/送ります/g, "お送りいたします"],
  [/確認します/g, "確認いたします"],
];

const TO_CASUAL: Array<[RegExp, string]> = [
  [/でございます/g, "だ"],
  [/いたします/g, "する"],
  [/いたしました/g, "した"],
  [/ございます/g, "ある"],
  [/です/g, "だ"],
  [/します/g, "する"],
  [/ました/g, "た"],
  [/ます/g, "る"],
  [/承知いたしました/g, "了解"],
  [/申し訳ございません/g, "ごめん"],
];

export function applyKeigo(
  text: string,
  level: KeigoLevel,
): { text: string; changes: TextChange[] } {
  const original = text;
  let next = text;
  const rules = level === "casual" ? TO_CASUAL : level === "business" ? [...TO_POLITE, ...TO_BUSINESS] : TO_POLITE;
  for (const [pattern, replacement] of rules) {
    next = next.replace(pattern, replacement);
  }
  if (level === "business") {
    next = next
      .replace(/いたしいたします/g, "いたします")
      .replace(/でござでございます/g, "でございます")
      .replace(/ごご/g, "ご");
  }
  const changes: TextChange[] = [];
  if (next !== original) {
    changes.push({
      kind: "keigo",
      before: original,
      after: next,
      detail: `Applied Japanese ${level} register`,
    });
  }
  return { text: next, changes };
}
