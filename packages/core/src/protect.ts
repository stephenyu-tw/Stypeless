const TOKEN = /(?:https?:\/\/[^\s]+)|(?:\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b)|(?:\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b)|(?:\b\d+\.\d+\b)|(?:\b\d{1,2}:\d{2}(?::\d{2})?\b)|(?:\b[A-Za-z_][A-Za-z0-9_]*\.[A-Za-z0-9_.]+\b)|(?:\.[A-Za-z][A-Za-z0-9_-]*\b)|(?:\b[A-Za-z][A-Za-z0-9]*_[A-Za-z0-9_]+\b)/gi;

export function protectSensitiveSpans(text: string): { text: string; restore: (value: string) => string } {
  const held: string[] = [];
  const next = text.replace(TOKEN, (match) => {
    const index = held.length;
    held.push(match);
    return `§§${index}§§`;
  });
  return {
    text: next,
    restore: (value: string) => value.replace(/§§(\d+)§§/g, (_, index) => held[Number(index)] ?? ""),
  };
}
