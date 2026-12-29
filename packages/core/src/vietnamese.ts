import type { ProfileId, TextChange, VietnameseRegister } from "./types";

const VI_DIACRITIC =
  /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;

export function normalizeVietnamese(text: string): { text: string; changes: TextChange[] } {
  const original = text;
  let next = text.normalize("NFC");
  next = next.replace(/\s+([,.;:!?])/g, "$1").replace(/([,.;:!?])(\S)/g, (match, punct: string, nextChar: string, offset: number, source: string) => {
    if (punct === "." && /\d/.test(source[offset - 1] ?? "") && /\d/.test(nextChar)) return match;
    return `${punct} ${nextChar}`;
  });
  next = next.replace(/\s{2,}/g, " ").trim();
  if (next) next = next[0].toLocaleUpperCase("vi-VN") + next.slice(1);

  const changes: TextChange[] = [];
  if (next !== original) {
    changes.push({
      kind: "normalize",
      before: original,
      after: next,
      detail: "Preserved Vietnamese diacritics and normalized punctuation",
    });
  }
  return { text: next, changes };
}

export function hasVietnameseDiacritics(text: string): boolean {
  return VI_DIACRITIC.test(text);
}

export function resolveVietnameseRegister(
  profile: ProfileId | undefined,
  explicit?: VietnameseRegister,
): VietnameseRegister {
  if (explicit) return explicit;
  return profile === "email" ? "formal" : "colleague";
}

export function applyVietnameseRegister(
  text: string,
  register: VietnameseRegister,
  profile: ProfileId = "slack",
): { text: string; changes: TextChange[] } {
  const original = text.trim();
  let next = original;

  if (register === "formal" || profile === "email") {
    if (!/^(kính gửi|thưa|dear)\b/i.test(next)) {
      next = `Kính gửi anh/chị,\n\n${next}\n\nTrân trọng.`;
    }
  } else if (profile === "slack" || profile === "line") {
    next = next.replace(/^(kính gửi[^,\n]*,\s*)/i, "");
    next = next.replace(/\n*trân trọng\.?$/i, "");
    if (!/\b(anh|chị|em)\b/i.test(next) && next.length < 180) {
      next = next.replace(/[.。]?$/, "");
    }
  }

  const changes: TextChange[] = [];
  if (next !== original) {
    changes.push({
      kind: "register",
      before: original,
      after: next,
      detail:
        register === "formal"
          ? "Applied formal Vietnamese email register (Kính gửi / Trân trọng)"
          : "Applied colleague Vietnamese chat register (anh/chị/em)",
    });
  }
  return { text: next, changes };
}
