import type { Lang, TextChange } from "./types";

const ZH_FILLERS = ["嗯嗯", "呃呃", "那個那個", "就是就是", "然後然後", "嗯", "呃", "那個", "就是", "然後", "怎麼說"];
const JA_FILLERS = ["えーと", "えっと", "あのー", "あの", "そのー", "まあ", "なんか", "ええっと", "うーん"];
const VI_MULTI = ["nói chung là", "kiểu như", "thì là", "thế thì", "tức là"];
const VI_SINGLE = ["ừm", "ờm", "ờ", "ừ", "à"];
const EN_MULTI = ["you know", "i mean", "sort of", "kind of"];
const EN_SINGLE = ["um", "uh", "erm", "ah", "like", "basically"];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripList(text: string, fillers: string[], glued: boolean): { text: string; removed: string[] } {
  const removed: string[] = [];
  let next = text;
  for (const filler of fillers) {
    if (glued) {
      const re = new RegExp(escapeRegExp(filler), "g");
      next = next.replace(re, () => {
        removed.push(filler);
        return "";
      });
    } else {
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(filler)}(?![\\p{L}\\p{N}])[,]?`, "giu");
      next = next.replace(re, () => {
        removed.push(filler);
        return " ";
      });
    }
  }
  return { text: next, removed };
}

export function removeFillers(
  text: string,
  lang: Lang,
): { text: string; changes: TextChange[]; count: number } {
  const original = text;
  let working = text;
  const removed: string[] = [];

  const apply = (result: { text: string; removed: string[] }) => {
    working = result.text;
    removed.push(...result.removed);
  };

  if (lang === "zh-TW" || lang === "ja") {
    apply(stripList(working, lang === "ja" ? JA_FILLERS : ZH_FILLERS, true));
    apply(stripList(working, EN_MULTI, false));
    apply(stripList(working, EN_SINGLE, false));
    if (lang === "zh-TW") {
      working = working.replace(/啊(?=然後|那就|我們|我)/g, "").replace(/啊$/g, "");
    }
    if (lang === "ja") {
      working = working.replace(/その(?=資料|件|話)/g, "");
    }
  } else if (lang === "vi") {
    apply(stripList(working, VI_MULTI, false));
    apply(stripList(working, VI_SINGLE, false));
    apply(stripList(working, EN_MULTI, false));
    apply(stripList(working, EN_SINGLE, false));
  } else {
    apply(stripList(working, EN_MULTI, false));
    apply(stripList(working, EN_SINGLE, false));
    working = working.replace(/\bso\b/gi, " ");
  }

  working = working.replace(/\b(\w+)\s+\1\b/gi, "$1");
  working = working.replace(/\s{2,}/g, " ").replace(/\s+([，。！？、,.!?])/g, "$1").trim();
  working = working.replace(/^[，,、\s]+/, "");

  const changes: TextChange[] = [];
  if (working !== original) {
    changes.push({
      kind: "filler",
      before: original,
      after: working,
      detail: removed.length ? `Removed fillers: ${[...new Set(removed)].join(", ")}` : "Removed fillers",
    });
  }
  return { text: working, changes, count: removed.length };
}
