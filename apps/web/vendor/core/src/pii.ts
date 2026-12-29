import type { PiiMatch, TextChange } from "./types";

const EMAIL = /\b[A-Z0-9._%+-]{1,64}@[A-Z0-9.-]{1,255}\.[A-Z]{2,24}\b/gi;
const PHONE = /\+?\d[\d\s-]{7,16}\d/g;
const TW_MOBILE = /\b09\d{2}[\s-]?\d{3}[\s-]?\d{3}\b/g;
const CARD = /\b\d(?:[ -]?\d){12,18}\b/g;
const API_KEY =
  /\b(?:sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|Bearer\s+[A-Za-z0-9._\-]{16,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9._-]{10,})\b/g;
const TW_ID = /\b[A-Z][12]\d{8}\b/g;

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

export function findPii(text: string): PiiMatch[] {
  const found = [
    ...findEmailsLinear(text),
    ...collect(text, API_KEY, "api_key"),
    ...collect(text, TW_ID, "tw_national_id", isValidTaiwanId),
    ...collect(text, CARD, "credit_card", luhnValid),
    ...collect(text, TW_MOBILE, "phone"),
    ...collect(text, PHONE, "phone", (value) => value.replace(/\D/g, "").length >= 8),
  ].sort((a, b) => a.start - b.start || b.end - a.end);

  const deduped: PiiMatch[] = [];
  for (const match of found) {
    if (deduped.some((prev) => match.start < prev.end && match.end > prev.start)) continue;
    deduped.push(match);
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
