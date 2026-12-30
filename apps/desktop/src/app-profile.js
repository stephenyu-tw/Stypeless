const PROFILE_RULES = [
  { profile: "vscode", tests: [/com\.microsoft\.VSCode/i, /com\.todesktop\./i, /vscode/i, /visual studio code/i, /github/i] },
  { profile: "email", tests: [/com\.apple\.mail/i, /outlook/i, /gmail/i, /mail/i, /thunderbird/i, /spark/i] },
  { profile: "notion", tests: [/notion/i] },
  { profile: "line", tests: [/jp\.naver\.line/i, /\bline\b/i] },
  { profile: "slack", tests: [/slack/i, /discord/i, /telegram/i, /messages/i, /imessage/i] },
];

function haystack(context = {}) {
  return [context.bundleId, context.appName, context.windowTitle, context.role, context.subrole]
    .filter(Boolean)
    .join(" ");
}

function mapContextToProfile(context = {}, fallback = "slack") {
  const text = haystack(context);
  if (!text.trim()) {
    return { profile: fallback || "slack", source: "fallback", matched: "" };
  }
  for (const rule of PROFILE_RULES) {
    const hit = rule.tests.find((pattern) => pattern.test(text));
    if (hit) {
      return { profile: rule.profile, source: "ax-context", matched: String(hit) };
    }
  }
  return { profile: fallback || "slack", source: "fallback", matched: "" };
}

function summarizeContext(context = {}) {
  const appName = String(context.appName || context.name || "").trim();
  const windowTitle = String(context.windowTitle || "").trim();
  if (appName && windowTitle && windowTitle !== appName) return `${appName} · ${windowTitle}`;
  return appName || windowTitle || "Active app";
}

function normalizeContext(raw = {}, fallbackName = "Active app") {
  return {
    appName: String(raw.appName || raw.name || fallbackName),
    bundleId: String(raw.bundleId || ""),
    windowTitle: String(raw.windowTitle || ""),
    role: String(raw.role || ""),
    subrole: String(raw.subrole || ""),
    selectedText: String(raw.selectedText || ""),
    trusted: Boolean(raw.trusted),
    source: String(raw.source || "unknown"),
  };
}

module.exports = {
  mapContextToProfile,
  summarizeContext,
  normalizeContext,
};
