import type { Lang, ProfileId, ProfileRules, TextChange } from "./types";

export const PROFILES: Record<ProfileId, ProfileRules> = {
  slack: {
    id: "slack",
    name: "Slack",
    tone: "casual",
    useMarkdown: true,
    preferBullets: true,
    sentencePunctuation: false,
    codeComments: false,
  },
  email: {
    id: "email",
    name: "Email / Gmail",
    tone: "formal",
    useMarkdown: false,
    preferBullets: false,
    sentencePunctuation: true,
    codeComments: false,
  },
  notion: {
    id: "notion",
    name: "Notion",
    tone: "neutral",
    useMarkdown: true,
    preferBullets: true,
    sentencePunctuation: true,
    codeComments: false,
  },
  vscode: {
    id: "vscode",
    name: "VS Code / GitHub PR",
    tone: "neutral",
    useMarkdown: true,
    preferBullets: true,
    sentencePunctuation: true,
    codeComments: true,
  },
  line: {
    id: "line",
    name: "LINE",
    tone: "casual",
    useMarkdown: false,
    preferBullets: false,
    sentencePunctuation: false,
    codeComments: false,
  },
  custom: {
    id: "custom",
    name: "Custom",
    tone: "neutral",
    useMarkdown: true,
    preferBullets: true,
    sentencePunctuation: true,
    codeComments: false,
  },
};

export function resolveProfile(id: ProfileId = "slack", custom?: Partial<ProfileRules>): ProfileRules {
  const base = PROFILES[id] ?? PROFILES.slack;
  return { ...base, ...custom, id };
}

export function applyProfile(
  text: string,
  profile: ProfileRules,
  lang: Lang,
): { text: string; changes: TextChange[] } {
  const original = text.trim();
  let next = original;

  if (profile.codeComments && next && !next.startsWith("//") && !next.startsWith("#") && !next.startsWith("/*")) {
    next = next
      .split(/\n+/)
      .map((line) => (line.trim() ? `// ${line.trim()}` : line))
      .join("\n");
  }

  if (profile.preferBullets) {
    next = maybeBulletize(next, profile.useMarkdown);
  }

  if (profile.sentencePunctuation) {
    next = ensureTerminalPunctuation(next, lang);
  } else if (profile.id === "slack" || profile.id === "line") {
    next = next.replace(/[。.]$/, "");
  }

  if (profile.id === "email" && lang === "zh-TW" && !/您好|你好|Hi|Dear/.test(next)) {
    next = `您好，\n\n${next}\n\n謝謝。`;
  }
  if (profile.id === "email" && lang === "ja" && !/お世話|こんにちは/.test(next)) {
    next = `お世話になっております。\n\n${next}\n\nよろしくお願いいたします。`;
  }
  if (profile.id === "email" && lang === "en" && !/^(hi|hello|dear)\b/i.test(next)) {
    next = `Hi,\n\n${next}\n\nThanks.`;
  }
  if (profile.id === "email" && lang === "vi" && !/^(kính gửi|thưa|dear)\b/i.test(next)) {
    next = `Kính gửi anh/chị,\n\n${next}\n\nTrân trọng.`;
  }
  if ((profile.id === "slack" || profile.id === "line") && lang === "vi") {
    next = next.replace(/^(kính gửi[^,\n]*,\s*)/i, "").replace(/\n*trân trọng\.?$/i, "").trim();
  }

  const changes: TextChange[] = [];
  if (next !== original) {
    changes.push({
      kind: "profile",
      before: original,
      after: next,
      detail: `Applied ${profile.name} style profile`,
    });
  }
  return { text: next, changes };
}

function maybeBulletize(text: string, markdown: boolean): string {
  const parts = text
    .split(/(?:；|;|\n|(?:，|,)\s*(?=第一|第二|第三|首先|其次|最後|まず|次に|最後に|first|second|third))/i)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length < 3) return text;
  const bullet = markdown ? "- " : "• ";
  return parts.map((part) => (part.startsWith("- ") || part.startsWith("• ") ? part : `${bullet}${part}`)).join("\n");
}

function ensureTerminalPunctuation(text: string, lang: Lang): string {
  if (!text) return text;
  if (/[.!?。！？]$/.test(text) || text.includes("\n")) return text;
  return lang === "zh-TW" || lang === "ja" ? `${text}。` : `${text}.`;
}
