const TOKEN = /(?:https?:\/\/[^\s]+)|(?:\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b)|(?:\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b)|(?:\b\d+(?:\.\d+)+\b)|(?:\b\d+\.\d+\b)|(?:\b\d{1,2}:\d{2}(?::\d{2})?\b)|(?:\b[A-Za-z_][A-Za-z0-9_]*\.[A-Za-z0-9_.]+\b)|(?:\.[A-Za-z][A-Za-z0-9_-]*\b)|(?:\b[A-Za-z][A-Za-z0-9]*_[A-Za-z0-9_]+\b)/gi;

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
  const next = text.replace(TOKEN, (match) => {
    const index = held.length;
    held.push(match);
    return `${sentinel}${index}${sentinel}`;
  });
  const escaped = sentinel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const restoreRe = new RegExp(`${escaped}(\\d+)${escaped}`, "g");
  return {
    text: next,
    restore: (value: string) => value.replace(restoreRe, (_, index) => held[Number(index)] ?? ""),
  };
}
