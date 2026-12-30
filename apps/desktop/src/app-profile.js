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

function isSecureField(role, subrole) {
  const haystack = `${role || ""} ${subrole || ""}`.toLowerCase();
  return haystack.includes("secure") || haystack.includes("password");
}

function capText(value, limit) {
  const text = String(value || "");
  return text.length > limit ? text.slice(0, limit) : text;
}

function normalizeContext(raw = {}, fallbackName = "Active app") {
  const role = capText(raw.role, 120);
  const subrole = capText(raw.subrole, 120);
  return {
    appName: capText(raw.appName || raw.name || fallbackName, 200),
    bundleId: capText(raw.bundleId, 200),
    windowTitle: capText(raw.windowTitle, 500),
    role,
    subrole,
    selectedText: isSecureField(role, subrole) ? "" : capText(raw.selectedText, 2000),
    trusted: Boolean(raw.trusted),
    source: String(raw.source || "unknown"),
  };
}

module.exports = {
  mapContextToProfile,
  summarizeContext,
  normalizeContext,
  isSecureField,
};
