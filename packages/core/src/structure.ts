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
    next = next.replace(/(^|[^A-Za-z])i(?=[^A-Za-z]|$)/g, "$1I");
    next = next.replace(/(^|[.!?]\s+)([a-z])(?![A-Z])/g, (_, prefix: string, letter: string) => prefix + letter.toUpperCase());
    next = capitalizePreservingBrands(next, "en");
  }
  if (lang === "vi") {
    next = next.replace(/(^|[.!?]\s+)(\p{Ll})/gu, (_, prefix: string, letter: string) => prefix + letter.toLocaleUpperCase("vi-VN"));
    next = capitalizePreservingBrands(next, "vi");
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

function capitalizePreservingBrands(text: string, lang: "en" | "vi"): string {
  if (!text) return text;
  const first = text[0] ?? "";
  const second = text[1] ?? "";
  if (/[a-z]/.test(first) && /[A-Z]/.test(second)) return text;
  return lang === "vi" ? first.toLocaleUpperCase("vi-VN") + text.slice(1) : first.toUpperCase() + text.slice(1);
}
