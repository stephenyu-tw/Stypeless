import type { PiiMatch, TextChange } from "./types";

const TW_ID = /\b[A-Z][12]\d{8}\b/g;

function isWordChar(ch: string | undefined): boolean {
  return Boolean(ch && /[A-Za-z0-9_]/.test(ch));
}

function pushMatch(matches: PiiMatch[], kind: PiiMatch["kind"], text: string, start: number, end: number) {
  const value = text.slice(start, end);
  matches.push({ kind, value, start, end, masked: mask(kind, value) });
}

function findEmailsLinear(text: string): PiiMatch[] {
  const matches: PiiMatch[] = [];
  let from = 0;
  while (from < text.length) {
    const at = text.indexOf("@", from);
    if (at < 0) break;
    let start = at - 1;
    while (start >= 0 && /[A-Z0-9._%+-]/i.test(text[start] ?? "")) start -= 1;
    start += 1;
    let end = at + 1;
    while (end < text.length && /[A-Z0-9.-]/i.test(text[end] ?? "")) end += 1;
    const value = text.slice(start, end);
    if (start < at && value.includes(".") && /@[A-Z0-9.-]+\.[A-Z]{2,24}$/i.test(value)) {
      matches.push({ kind: "email", value, start, end, masked: mask("email", value) });
    }
    from = at + 1;
  }
  return matches;
}

const TW_ID_MAP: Record<string, number> = {
  A: 10, B: 11, C: 12, D: 13, E: 14, F: 15, G: 16, H: 17, I: 34, J: 18,
  K: 19, L: 20, M: 21, N: 22, O: 35, P: 23, Q: 24, R: 25, S: 26, T: 27,
  U: 28, V: 29, W: 32, X: 30, Y: 31, Z: 33,
};

export function isValidTaiwanId(value: string): boolean {
  const id = value.toUpperCase();
  if (!/^[A-Z][12]\d{8}$/.test(id)) return false;
  const mapped = TW_ID_MAP[id[0]];
  if (!mapped) return false;
  const digits = [Math.floor(mapped / 10), mapped % 10, ...id.slice(1).split("").map(Number)];
  const weights = [1, 9, 8, 7, 6, 5, 4, 3, 2, 1, 1];
  const sum = digits.reduce((acc, digit, index) => acc + digit * weights[index], 0);
  return sum % 10 === 0;
}

export function luhnValid(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = Number(digits[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

function mask(kind: PiiMatch["kind"], value: string): string {
  if (kind === "email") {
    const [user, domain] = value.split("@");
    return `${user.slice(0, 1)}***@${domain}`;
  }
  if (kind === "phone") return value.replace(/\d(?=\d{2})/g, "*");
  if (kind === "credit_card") return "**** **** **** " + value.replace(/\D/g, "").slice(-4);
  if (kind === "tw_national_id") return `${value[0]}*******${value.slice(-2)}`;
  return `${value.slice(0, 4)}…redacted`;
}

function collect(text: string, regex: RegExp, kind: PiiMatch["kind"], accept?: (value: string) => boolean): PiiMatch[] {
  const matches: PiiMatch[] = [];
  const re = new RegExp(regex.source, regex.flags);
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    const value = match[0];
    if (accept && !accept(value)) continue;
    matches.push({
      kind,
      value,
      start: match.index,
      end: match.index + value.length,
      masked: mask(kind, value),
    });
  }
  return matches;
}

function takeToken(text: string, start: number, pred: (ch: string) => boolean, max = 256): number {
  let end = start;
  while (end < text.length && end - start < max && pred(text[end] ?? "")) end += 1;
  return end;
}

function findApiKeysLinear(text: string): PiiMatch[] {
  const matches: PiiMatch[] = [];
  let i = 0;
  while (i < text.length) {
    if (i > 0 && isWordChar(text[i - 1])) {
      i += 1;
      continue;
    }
    let end = -1;
    if (text.startsWith("sk-", i)) {
      end = takeToken(text, i + 3, (ch) => /[A-Za-z0-9]/.test(ch));
      if (end - (i + 3) < 16) end = -1;
    } else if (text.startsWith("ghp_", i)) {
      end = takeToken(text, i + 4, (ch) => /[A-Za-z0-9]/.test(ch));
      if (end - (i + 4) < 20) end = -1;
    } else if (text.startsWith("xox", i) && "baprs".includes(text[i + 3] ?? "") && text[i + 4] === "-") {
      end = takeToken(text, i + 5, (ch) => /[A-Za-z0-9-]/.test(ch));
      if (end - (i + 5) < 10) end = -1;
    } else if (text.startsWith("AKIA", i) && /^[0-9A-Z]{16}$/.test(text.slice(i + 4, i + 20))) {
      end = i + 20;
    } else if (text.startsWith("Bearer", i) && /\s/.test(text[i + 6] ?? "")) {
      let tokenStart = i + 6;
      while (tokenStart < text.length && /\s/.test(text[tokenStart] ?? "")) tokenStart += 1;
      end = takeToken(text, tokenStart, (ch) => /[A-Za-z0-9._-]/.test(ch));
      if (end - tokenStart < 16) end = -1;
    } else if (text.startsWith("eyJ", i)) {
      const first = takeToken(text, i, (ch) => /[A-Za-z0-9_-]/.test(ch));
      if (first - i >= 13 && text[first] === ".") {
        const second = takeToken(text, first + 1, (ch) => /[A-Za-z0-9._-]/.test(ch));
        if (second - (first + 1) >= 10) end = second;
      }
    }
    if (end > i && (end === text.length || !isWordChar(text[end]))) {
      pushMatch(matches, "api_key", text, i, end);
      i = end;
      continue;
    }
    i += 1;
  }
  return matches;
}

function findCardsLinear(text: string): PiiMatch[] {
  const matches: PiiMatch[] = [];
  let i = 0;
  while (i < text.length) {
    if (!/\d/.test(text[i] ?? "") || (i > 0 && isWordChar(text[i - 1]))) {
      i += 1;
      continue;
    }
    let end = i;
    let digits = 0;
    while (end < text.length && digits < 19) {
      const ch = text[end] ?? "";
      if (/\d/.test(ch)) {
        digits += 1;
        end += 1;
        continue;
      }
      if ((ch === " " || ch === "-") && /\d/.test(text[end + 1] ?? "")) {
        end += 1;
        continue;
      }
      break;
    }
    if (digits >= 13 && digits <= 19 && (end === text.length || !isWordChar(text[end])) && luhnValid(text.slice(i, end))) {
      pushMatch(matches, "credit_card", text, i, end);
      i = end;
      continue;
    }
    i += 1;
  }
  return matches;
}

function findPhonesLinear(text: string): PiiMatch[] {
  const matches: PiiMatch[] = [];
  let i = 0;
  while (i < text.length) {
    const startsPlus = text[i] === "+" && /\d/.test(text[i + 1] ?? "");
    if (!startsPlus && !/\d/.test(text[i] ?? "")) {
      i += 1;
      continue;
    }
    if (i > 0 && isWordChar(text[i - 1]) && !startsPlus) {
      i += 1;
      continue;
    }
    let end = startsPlus ? i + 1 : i;
    let digits = 0;
    while (end < text.length && digits < 16) {
      const ch = text[end] ?? "";
      if (/\d/.test(ch)) {
        digits += 1;
        end += 1;
        continue;
      }
      if ((ch === " " || ch === "-") && /\d/.test(text[end + 1] ?? "")) {
        end += 1;
        continue;
      }
      break;
    }
    const value = text.slice(i, end);
    const twMobile = /^09\d{2}[\s-]?\d{3}[\s-]?\d{3}$/.test(value);
    if ((twMobile || digits >= 8) && (end === text.length || !/\d/.test(text[end] ?? ""))) {
      pushMatch(matches, "phone", text, i, end);
      i = end;
      continue;
    }
    i += 1;
  }
  return matches;
}

export function findPii(text: string): PiiMatch[] {
  const found = [
    ...findEmailsLinear(text),
    ...findApiKeysLinear(text),
    ...collect(text, TW_ID, "tw_national_id", isValidTaiwanId),
    ...findCardsLinear(text),
    ...findPhonesLinear(text),
  ].sort((a, b) => a.start - b.start || b.end - a.end);

  const deduped: PiiMatch[] = [];
  let coveredUntil = -1;
  for (const match of found) {
    if (match.start < coveredUntil) continue;
    deduped.push(match);
    coveredUntil = match.end;
  }
  return deduped;
}

export function redactPii(text: string): { text: string; matches: PiiMatch[]; changes: TextChange[] } {
  const matches = findPii(text);
  if (!matches.length) return { text, matches, changes: [] };
  let next = "";
  let cursor = 0;
  for (const match of matches) {
    next += text.slice(cursor, match.start) + match.masked;
    cursor = match.end;
  }
  next += text.slice(cursor);
  return {
    text: next,
    matches,
    changes: matches.map((match) => ({
      kind: "pii" as const,
      before: match.value,
      after: match.masked,
      detail: `Redacted ${match.kind.replaceAll("_", " ")}`,
    })),
  };
}
