import type { Lang, TextChange } from "./types";

export function structureText(
  text: string,
  lang: Lang,
): { text: string; changes: TextChange[] } {
  const original = text;
  let next = text.trim();

  next = next
    .replace(/(?:第一|首先)[，,、:]+/g, "\n1. ")
    .replace(/(?:第二|其次)[，,、:]+/g, "\n2. ")
    .replace(/(?:第三|最後)[，,、:]+/g, "\n3. ")
    .replace(/(?:まず)[、,]+/g, "\n1. ")
    .replace(/(?:次に)[、,]+/g, "\n2. ")
    .replace(/(?:最後に)[、,]+/g, "\n3. ")
    .replace(/\b(?:first|firstly)[,:]+/gi, "\n1. ")
    .replace(/\b(?:second|secondly)[,:]+/gi, "\n2. ")
    .replace(/\b(?:third|finally)[,:]+/gi, "\n3. ")
    .replace(/\b(?:thứ nhất|đầu tiên)[,:]+/gi, "\n1. ")
    .replace(/\b(?:thứ hai|tiếp theo)[,:]+/gi, "\n2. ")
    .replace(/\b(?:thứ ba|cuối cùng)[,:]+/gi, "\n3. ")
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
