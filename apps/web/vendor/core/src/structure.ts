import type { Lang, TextChange } from "./types";

export function structureText(
  text: string,
  lang: Lang,
): { text: string; changes: TextChange[] } {
  const original = text;
  let next = text.trim();

  next = next
    .replace(/(?:第一|首先)[，,、:\s]*/g, "\n1. ")
    .replace(/(?:第二|其次)[，,、:\s]*/g, "\n2. ")
    .replace(/(?:第三|最後)[，,、:\s]*/g, "\n3. ")
    .replace(/(?:まず)[、,\s]*/g, "\n1. ")
    .replace(/(?:次に)[、,\s]*/g, "\n2. ")
    .replace(/(?:最後に)[、,\s]*/g, "\n3. ")
    .replace(/\b(?:first|firstly)[,:\s]+/gi, "\n1. ")
    .replace(/\b(?:second|secondly)[,:\s]+/gi, "\n2. ")
    .replace(/\b(?:third|finally)[,:\s]+/gi, "\n3. ")
    .replace(/\b(?:thứ nhất|đầu tiên)[,:\s]+/gi, "\n1. ")
    .replace(/\b(?:thứ hai|tiếp theo)[,:\s]+/gi, "\n2. ")
    .replace(/\b(?:thứ ba|cuối cùng)[,:\s]+/gi, "\n3. ")
    .replace(/^\n/, "")
    .trim();

  if (lang === "en") {
    next = next.replace(/\bi\b/g, "I");
    next = next.replace(/(^|[.!?]\s+)([a-z])/g, (_, prefix: string, letter: string) => prefix + letter.toUpperCase());
    if (next) next = next[0].toUpperCase() + next.slice(1);
  }
  if (lang === "vi") {
    next = next.replace(/(^|[.!?]\s+)(\p{Ll})/gu, (_, prefix: string, letter: string) => prefix + letter.toLocaleUpperCase("vi-VN"));
    if (next) next = next[0].toLocaleUpperCase("vi-VN") + next.slice(1);
  }

  const changes: TextChange[] = [];
  if (next !== original) {
    changes.push({
      kind: "structure",
      before: original,
      after: next,
      detail: "Structured lists, sentences, and casing",
    });
  }
  return { text: next, changes };
}
