import type { DiffToken, TextChange } from "./types";

export function diffTexts(raw: string, polished: string, changes: TextChange[] = []): DiffToken[] {
  if (raw === polished) return [{ type: "equal", text: polished }];

  const tokens: DiffToken[] = [];
  const rawParts = tokenize(raw);
  const polishedParts = tokenize(polished);
  const max = Math.max(rawParts.length, polishedParts.length);

  let i = 0;
  let j = 0;
  while (i < rawParts.length || j < polishedParts.length) {
    const left = rawParts[i];
    const right = polishedParts[j];
    if (left !== undefined && right !== undefined && left === right) {
      push(tokens, { type: "equal", text: left });
      i += 1;
      j += 1;
      continue;
    }
    if (left !== undefined && (right === undefined || !polishedParts.slice(j, j + 4).includes(left))) {
      push(tokens, { type: "removed", text: left, kind: inferKind(left, changes) });
      i += 1;
      continue;
    }
    if (right !== undefined) {
      push(tokens, { type: "added", text: right, kind: inferKind(right, changes) });
      j += 1;
      continue;
    }
    break;
  }

  if (!tokens.length && max) {
    return [
      { type: "removed", text: raw },
      { type: "added", text: polished },
    ];
  }
  return tokens;
}

function tokenize(text: string): string[] {
  return text.split(/(\s+|[\u4e00-\u9fff]|[\u3040-\u30ff])/).filter((part) => part.length > 0);
}

export function formatDiffTokens(tokens: DiffToken[]): DiffToken[] {
  const formatted: DiffToken[] = [];
  for (const token of tokens) {
    const last = formatted[formatted.length - 1];
    if (
      last &&
      last.type !== token.type &&
      /\S$/.test(last.text) &&
      /^\S/.test(token.text)
    ) {
      formatted.push({ type: "equal", text: " " });
    }
    formatted.push({ ...token });
  }
  return formatted;
}

function push(tokens: DiffToken[], token: DiffToken) {
  const last = tokens[tokens.length - 1];
  if (last && last.type === token.type && last.kind === token.kind) {
    last.text += token.text;
    return;
  }
  tokens.push({ ...token });
}

function inferKind(text: string, changes: TextChange[]): DiffToken["kind"] {
  const hit = changes.find((change) => change.before.includes(text) || change.after.includes(text));
  return hit?.kind;
}
