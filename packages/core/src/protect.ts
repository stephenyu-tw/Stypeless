function isWordChar(ch: string | undefined): boolean {
  return Boolean(ch && /[A-Za-z0-9_]/.test(ch));
}

function isSpace(ch: string | undefined): boolean {
  return !ch || /\s/.test(ch);
}

function takeWhile(text: string, start: number, pred: (ch: string) => boolean): number {
  let end = start;
  while (end < text.length && pred(text[end] ?? "")) end += 1;
  return end;
}

function matchUrl(text: string, start: number): number {
  if (!(text.startsWith("http://", start) || text.startsWith("https://", start))) return -1;
  const end = takeWhile(text, start, (ch) => !/\s/.test(ch));
  return end > start + 7 ? end : -1;
}

function matchEmail(text: string, start: number): number {
  if (start > 0 && /[A-Z0-9._%+-]/i.test(text[start - 1] ?? "")) return -1;
  let i = start;
  while (i < text.length && /[A-Z0-9._%+-]/i.test(text[i] ?? "")) i += 1;
  if (i === start || text[i] !== "@") return -1;
  const domainStart = i + 1;
  i = domainStart;
  while (i < text.length && /[A-Z0-9.-]/i.test(text[i] ?? "")) i += 1;
  const value = text.slice(start, i);
  if (!/@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(value)) return -1;
  if (i < text.length && /[A-Z0-9._%+-]/i.test(text[i] ?? "")) return -1;
  return i;
}

function matchThousands(text: string, start: number): number {
  if (start > 0 && isWordChar(text[start - 1])) return -1;
  let i = start;
  let digits = 0;
  while (digits < 3 && i < text.length && /\d/.test(text[i] ?? "")) {
    i += 1;
    digits += 1;
  }
  if (!digits || text[i] !== ",") return -1;
  let groups = 0;
  while (text[i] === ",") {
    if (!/\d/.test(text[i + 1] ?? "") || !/\d/.test(text[i + 2] ?? "") || !/\d/.test(text[i + 3] ?? "")) return -1;
    if (/\d/.test(text[i + 4] ?? "")) return -1;
    i += 4;
    groups += 1;
  }
  if (!groups) return -1;
  if (text[i] === "." && /\d/.test(text[i + 1] ?? "")) {
    i += 1;
    while (i < text.length && /\d/.test(text[i] ?? "")) i += 1;
  }
  if (i < text.length && isWordChar(text[i])) return -1;
  return i;
}

function matchDecimal(text: string, start: number): number {
  if (start > 0 && isWordChar(text[start - 1])) return -1;
  let i = start;
  if (!/\d/.test(text[i] ?? "")) return -1;
  while (i < text.length && /\d/.test(text[i] ?? "")) i += 1;
  if (text[i] !== "." || !/\d/.test(text[i + 1] ?? "")) return -1;
  i += 1;
  while (i < text.length && /\d/.test(text[i] ?? "")) i += 1;
  while (text[i] === "." && /\d/.test(text[i + 1] ?? "")) {
    i += 1;
    while (i < text.length && /\d/.test(text[i] ?? "")) i += 1;
  }
  if (i < text.length && isWordChar(text[i])) return -1;
  return i;
}

function matchTime(text: string, start: number): number {
  if (start > 0 && isWordChar(text[start - 1])) return -1;
  let i = start;
  if (!/\d/.test(text[i] ?? "")) return -1;
  i += 1;
  if (/\d/.test(text[i] ?? "")) i += 1;
  if (text[i] !== ":" || !/\d/.test(text[i + 1] ?? "") || !/\d/.test(text[i + 2] ?? "")) return -1;
  i += 3;
  if (text[i] === ":" && /\d/.test(text[i + 1] ?? "") && /\d/.test(text[i + 2] ?? "")) i += 3;
  if (i < text.length && isWordChar(text[i])) return -1;
  return i;
}

function matchDottedIdent(text: string, start: number): number {
  if (start > 0 && isWordChar(text[start - 1])) return -1;
  if (!/[A-Za-z_]/.test(text[start] ?? "")) return -1;
  let i = start + 1;
  while (i < text.length && /[A-Za-z0-9_]/.test(text[i] ?? "")) i += 1;
  if (text[i] !== "." || !/[A-Za-z0-9_.]/.test(text[i + 1] ?? "")) return -1;
  i += 1;
  while (i < text.length && /[A-Za-z0-9_.]/.test(text[i] ?? "")) i += 1;
  return i;
}

function matchDotfile(text: string, start: number): number {
  if (text[start] !== "." || !/[A-Za-z]/.test(text[start + 1] ?? "")) return -1;
  if (start > 0 && !isSpace(text[start - 1]) && /[A-Za-z0-9_]/.test(text[start - 1] ?? "")) return -1;
  let i = start + 2;
  while (i < text.length && /[A-Za-z0-9_-]/.test(text[i] ?? "")) i += 1;
  if (i < text.length && isWordChar(text[i])) return -1;
  return i;
}

function matchSnake(text: string, start: number): number {
  if (start > 0 && isWordChar(text[start - 1])) return -1;
  if (!/[A-Za-z]/.test(text[start] ?? "")) return -1;
  let i = start + 1;
  while (i < text.length && /[A-Za-z0-9]/.test(text[i] ?? "")) i += 1;
  if (text[i] !== "_" || !/[A-Za-z0-9_]/.test(text[i + 1] ?? "")) return -1;
  i += 1;
  while (i < text.length && /[A-Za-z0-9_]/.test(text[i] ?? "")) i += 1;
  return i;
}

function nextProtectedEnd(text: string, start: number): number {
  const ch = text[start] ?? "";
  if (ch === "h") {
    const url = matchUrl(text, start);
    if (url > start) return url;
  }
  if (ch === ".") {
    const dotfile = matchDotfile(text, start);
    if (dotfile > start) return dotfile;
  }
  if (/[A-Za-z0-9_@]/.test(ch)) {
    const matchers = [matchEmail, matchThousands, matchDecimal, matchTime, matchDottedIdent, matchSnake];
    for (const match of matchers) {
      const end = match(text, start);
      if (end > start) return end;
    }
  }
  return -1;
}

function chooseSentinel(text: string): string {
  let index = 0;
  let sentinel = `\uE000STY${index}\uE001`;
  while (text.includes(sentinel) || text.includes(`\uE000STY`)) {
    index += 1;
    sentinel = `\uE000STY${index}\uE001`;
    if (index > 1000) {
      sentinel = `[[STYLELESS_PROTECT_${Date.now()}]]`;
      break;
    }
  }
  return sentinel;
}

export function protectSensitiveSpans(text: string): { text: string; restore: (value: string) => string } {
  const held: string[] = [];
  const sentinel = chooseSentinel(text);
  const parts: string[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    const end = nextProtectedEnd(text, cursor);
    if (end > cursor) {
      const index = held.length;
      held.push(text.slice(cursor, end));
      parts.push(`${sentinel}${index}${sentinel}`);
      cursor = end;
      continue;
    }
    parts.push(text[cursor] ?? "");
    cursor += 1;
  }
  const next = parts.join("");
  const escaped = sentinel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const restoreRe = new RegExp(`${escaped}(\\d+)${escaped}`, "g");
  return {
    text: next,
    restore: (value: string) => value.replace(restoreRe, (_, index) => held[Number(index)] ?? ""),
  };
}
