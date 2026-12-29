import type { Lang, TextChange } from "./types";

const CUE_PHRASES = [
  "不是這樣",
  "不對",
  "あいや",
  "じゃなくて",
  "ではなくて",
  "no wait",
  "wait no",
  "à không",
  "ý mình là",
  "ý tôi là",
];

const ZH_WEEKDAY = ["星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日", "星期天", "週一", "週二", "週三", "週四", "週五", "週六", "週日", "週天", "禮拜一", "禮拜二", "禮拜三", "禮拜四", "禮拜五", "禮拜六", "禮拜日", "禮拜天"];
const ZH_DAY = ["今天", "明天", "後天"];
const JA_WEEKDAY = ["月曜日", "火曜日", "水曜日", "木曜日", "金曜日", "土曜日", "日曜日"];
const EN_DAY = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "today", "tomorrow"];
const VI_DAY = ["thứ hai", "thứ ba", "thứ tư", "thứ năm", "thứ sáu", "thứ bảy", "chủ nhật", "hôm nay", "ngày mai", "ngày kia"];
const TRAIL_PUNCT = ". \t\n\r…";
const TRAIL_FILLERS = ["那個", "ですね", "です", "ừm", "嗯", "啊", "呃", "ね", "よ", "あ", "ờ", "à"];

function findLastCue(text: string): { index: number; length: number } | null {
  const lower = text.toLowerCase();
  let best: { index: number; length: number } | null = null;
  for (const phrase of CUE_PHRASES) {
    const needle = phrase.toLowerCase();
    let from = 0;
    while (from < lower.length) {
      const index = lower.indexOf(needle, from);
      if (index < 0) break;
      let start = index;
      let end = index + phrase.length;
      while (start > 0 && /[\s.…]/.test(text[start - 1] ?? "")) start -= 1;
      while (end < text.length && /[\s，,：:、]/.test(text[end] ?? "")) end += 1;
      if (!best || start > best.index || (start === best.index && end - start > best.length)) {
        best = { index: start, length: end - start };
      }
      from = index + needle.length;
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
    const timeIndex = findTimeTailIndex(trimmed, lang);
    if (timeIndex >= 0) {
      return fragmentStart + fragment.indexOf(trimmed) + timeIndex;
    }
    const words = trimmed.split(/\s+/).filter(Boolean);
    if (words.length <= 2) return fragmentStart + (fragment.length - fragment.trimStart().length);
    return before.lastIndexOf(words[words.length - 1]);
  }

  const timeIndex = findTimeTailIndex(trimmed, lang);
  if (timeIndex >= 0) {
    return fragmentStart + timeIndex;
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

function trimTrailingPunct(text: string): string {
  let end = text.length;
  while (end > 0 && TRAIL_PUNCT.includes(text[end - 1] ?? "")) end -= 1;
  return text.slice(0, end);
}

function stripTrailingFillers(text: string): string {
  let next = text;
  let changed = true;
  while (changed && next) {
    changed = false;
    for (const filler of TRAIL_FILLERS) {
      if (next.endsWith(filler)) {
        next = next.slice(0, -filler.length);
        changed = true;
        break;
      }
    }
  }
  return next;
}

function cleanBefore(text: string): string {
  return trimTrailingPunct(stripTrailingFillers(trimTrailingPunct(text)));
}

function isZhClockTail(value: string): boolean {
  let rest = value;
  if (rest.startsWith("上午") || rest.startsWith("下午") || rest.startsWith("晚上")) rest = rest.slice(2);
  if (rest.endsWith("半") && rest.includes("點")) rest = rest.slice(0, -1);
  if (!rest.endsWith("點")) return false;
  const clock = rest.slice(0, -1);
  return /^(?:\d{1,2}|[一二三四五六七八九十兩]+)$/.test(clock);
}

function isJaClockTail(value: string): boolean {
  let rest = value;
  if (rest.startsWith("午前") || rest.startsWith("午後")) rest = rest.slice(2);
  if (!rest.endsWith("時")) return false;
  const clock = rest.slice(0, -1);
  return /^(?:\d{1,2}|[一二三四五六七八九十]+)$/.test(clock);
}

function isEnClockTail(value: string): boolean {
  return /^(?:\d{1,2}(?::\d{2})?\s*(?:am|pm)?)$/i.test(value);
}

function findTimeTailIndex(text: string, lang: Lang): number {
  const max = Math.min(text.length, 48);
  for (let len = max; len >= 1; len -= 1) {
    const i = text.length - len;
    const slice = text.slice(i);
    const lowerSlice = slice.toLowerCase();
    if (lang === "zh-TW" && (ZH_WEEKDAY.includes(slice) || ZH_DAY.includes(slice) || isZhClockTail(slice))) return i;
    if (lang === "ja" && (JA_WEEKDAY.includes(slice) || isJaClockTail(slice))) return i;
    if (lang === "en") {
      const boundary = i === 0 || !/[A-Za-z0-9]/.test(text[i - 1] ?? "");
      if (boundary && (EN_DAY.includes(lowerSlice) || isEnClockTail(slice))) return i;
    }
    if (lang === "vi") {
      for (const day of VI_DAY) {
        if (lowerSlice === day) return i;
        if (lowerSlice.startsWith(`${day} lúc `)) {
          const rest = lowerSlice.slice(day.length + 5);
          if (/^\d{1,2}(?:\s*giờ(?:\s*(?:sáng|chiều|tối))?)?$/.test(rest)) return i;
        }
      }
    }
  }
  return -1;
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
