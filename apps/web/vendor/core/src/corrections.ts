import type { Lang, TextChange } from "./types";

const CUES: RegExp[] = [
  /(?:\.{2,}|…+)\s*(?:啊|嗯)?(?:不對|不是這樣)[，,：:\s]*(?:應該是|更正為?|改成|換成)?[，,：:\s]*/g,
  /(?:不對|不是這樣)[，,：:\s]+(?:應該是|更正為?|改成|換成)?[，,：:\s]*/g,
  /(?:\.{2,}|…+)\s*(?:應該是|更正為|改成|換成)[，,：:\s]*/g,
  /(?:\.{2,}|…+)?\s*あいや[、,\s]*/g,
  /(?:\.{2,}|…+)\s*いや[、,\s]*/g,
  /(?:じゃなくて|ではなくて)[、,\s]*/g,
  /(?:\.{2,}|…+)\s*(?:no wait|wait no|i mean|rather|correction)[,:\s]*/gi,
  /\b(?:no wait|wait no)\b[,:\s]*/gi,
  /(?:\.{2,}|…+)\s*(?:à không|ý mình là|ý tôi là|nhầm(?: rồi)?)[,:\s]*/gi,
  /\bà không\b[,:\s]*/gi,
];

const ZH_TIME_TAIL =
  /(?:星期|週|禮拜)[一二三四五六日天]|(?:今天|明天|後天)|(?:上午|下午|晚上)?(?:\d{1,2}|[一二三四五六七八九十兩]+)點(?:半)?$/;
const JA_TIME_TAIL = /(?:月|火|水|木|金|土|日)曜日|(?:午前|午後)?(?:\d{1,2}|[一二三四五六七八九十]+)時$/;
const EN_TIME_TAIL =
  /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tomorrow|\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b$/i;
const VI_TIME_TAIL =
  /(?:thứ\s*(?:hai|ba|tư|năm|sáu|bảy)|chủ nhật|hôm nay|ngày mai|ngày kia)(?:\s+lúc\s+\d{1,2}(?:\s*giờ(?:\s*(?:sáng|chiều|tối))?)?)?$/i;

function findLastCue(text: string): { index: number; length: number } | null {
  let best: { index: number; length: number } | null = null;
  for (const pattern of CUES) {
    const re = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`);
    let match: RegExpExecArray | null;
    while ((match = re.exec(text))) {
      if (!match[0].trim()) continue;
      if (!best || match.index > best.index || (match.index === best.index && match[0].length > best.length)) {
        best = { index: match.index, length: match[0].length };
      }
    }
  }
  return best;
}

function abandonedStart(before: string, lang: Lang): number {
  const boundary = Math.max(
    before.lastIndexOf("。"),
    before.lastIndexOf("！"),
    before.lastIndexOf("？"),
    before.lastIndexOf("."),
    before.lastIndexOf("!"),
    before.lastIndexOf("?"),
    before.lastIndexOf("\n"),
    before.lastIndexOf("，"),
    before.lastIndexOf(","),
    before.lastIndexOf("、"),
  );
  const fragmentStart = boundary >= 0 ? boundary + 1 : 0;
  const fragment = before.slice(fragmentStart);
  const trimmed = fragment.trimEnd();

  if (lang === "en" || lang === "vi") {
    const timeMatch = trimmed.match(lang === "vi" ? VI_TIME_TAIL : EN_TIME_TAIL);
    if (timeMatch && timeMatch.index !== undefined) {
      return fragmentStart + fragment.indexOf(trimmed) + timeMatch.index;
    }
    const words = trimmed.split(/\s+/).filter(Boolean);
    if (words.length <= 2) return fragmentStart + (fragment.length - fragment.trimStart().length);
    return before.lastIndexOf(words[words.length - 1]);
  }

  const timeTail = lang === "ja" ? JA_TIME_TAIL : ZH_TIME_TAIL;
  const timeMatch = trimmed.match(timeTail);
  if (timeMatch && timeMatch.index !== undefined) {
    return fragmentStart + trimmed.length - timeMatch[0].length;
  }

  const latin = trimmed.match(/^(.*\s)?([A-Za-z][A-Za-z0-9+._-]*)\s+([\u4e00-\u9fff].*)$/);
  if (latin) {
    return fragmentStart + (latin[1]?.length ?? 0) + latin[2].length + 1;
  }

  const compact = trimmed.replace(/\s+/g, "");
  if (compact.length <= 12) return fragmentStart + (fragment.length - fragment.trimStart().length);
  const retract = Math.min(8, compact.length);
  let seen = 0;
  for (let i = before.length - 1; i >= fragmentStart; i -= 1) {
    if (!/\s/.test(before[i])) seen += 1;
    if (seen >= retract) return i;
  }
  return fragmentStart;
}

function replacementTimeStart(before: string, replacement: string, lang: Lang): number | null {
  const replacementHasTime =
    lang === "en"
      ? /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,2}\s*(?:am|pm))\b/i.test(replacement)
      : lang === "vi"
        ? /(?:thứ\s*(?:hai|ba|tư|năm|sáu|bảy)|chủ nhật|\d{1,2}\s*giờ)/i.test(replacement)
        : /(?:星期|週|禮拜)[一二三四五六日天]|(?:月|火|水|木|金|土|日)曜日|(?:上午|下午|午前|午後)/.test(replacement);
  if (!replacementHasTime) return null;
  const pattern =
    lang === "ja"
      ? /(?:月|火|水|木|金|土|日)曜日/g
      : lang === "en"
        ? /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi
        : lang === "vi"
          ? /thứ\s*(?:hai|ba|tư|năm|sáu|bảy)|chủ nhật/gi
          : /(?:星期|週|禮拜)[一二三四五六日天]/g;
  let last = -1;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(before))) last = match.index;
  return last >= 0 ? last : null;
}

function cleanBefore(text: string): string {
  return text
    .replace(/[.\s…]+$/g, "")
    .replace(/(?:嗯|啊|呃|那個|ですね|です|ね|よ|あ|ừm|ờ|à)+$/g, "")
    .replace(/[.\s…]+$/g, "");
}

export function resolveSelfCorrections(
  text: string,
  lang: Lang,
): { text: string; changes: TextChange[]; count: number } {
  let working = text;
  const changes: TextChange[] = [];
  let count = 0;

  for (let i = 0; i < 8; i += 1) {
    const cue = findLastCue(working);
    if (!cue || cue.index === 0) break;
    const replacement = working.slice(cue.index + cue.length).trim();
    if (!replacement) break;
    const before = cleanBefore(working.slice(0, cue.index));
    const timeStart = replacementTimeStart(before, replacement, lang);
    const start = timeStart ?? abandonedStart(before, lang);
    const abandoned = before.slice(start).trim();
    const prefix = before.slice(0, start).replace(/[.…]+$/g, "").replace(/\s+$/g, lang === "en" || lang === "vi" ? " " : "");
    const joiner =
      prefix && replacement && /[A-Za-z0-9À-ỹ]$/u.test(prefix) && /^[A-Za-z0-9À-ỹ]/u.test(replacement)
        ? " "
        : prefix && (lang === "en" || lang === "vi") && !/\s$/.test(prefix)
          ? " "
          : "";
    const next = `${prefix}${joiner}${replacement}`.replace(/[^\S\n]{2,}/g, " ").trim();
    if (!next || next === working) break;
    changes.push({
      kind: "correction",
      before: abandoned || before,
      after: replacement,
      detail: "Kept the final spoken intent after a self-correction",
    });
    working = next;
    count += 1;
  }

  return { text: working, changes, count };
}
