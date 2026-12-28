import type { GlossaryTerm, TextChange } from "./types";

export const DEFAULT_GLOSSARY: GlossaryTerm[] = [
  {
    term: "知識衛星",
    aliases: ["知识卫星", "知識 衛星"],
    phonetic: ["zhi shi wei xing"],
    definition: "Taiwan knowledge-media brand",
    scope: "organization",
    locale: "zh-TW",
  },
  {
    term: "Qwen3-ASR",
    aliases: ["Qwen3 ASR", "qwen3 asr", "千問三語音"],
    phonetic: ["qwen three asr"],
    definition: "Open multilingual ASR model family",
    scope: "organization",
    locale: "any",
  },
  {
    term: "Antigravity",
    aliases: ["anti gravity", "Anti Gravity", "反重力"],
    definition: "Partner engineering team name",
    scope: "organization",
    locale: "any",
  },
  {
    term: "Fun-ASR-Nano",
    aliases: ["Fun ASR Nano", "fun asr nano"],
    definition: "Compact FunASR model",
    scope: "organization",
    locale: "any",
  },
  {
    term: "SenseVoiceSmall",
    aliases: ["SenseVoice Small", "sense voice small"],
    definition: "SenseVoice compact ASR model",
    scope: "organization",
    locale: "any",
  },
  {
    term: "Stypeless",
    aliases: ["stypeless", "Stype less", "VoxForge", "vox forge", "Vox Forge"],
    definition: "This product",
    scope: "organization",
    locale: "any",
  },
  {
    term: "Knowledge Satellite",
    aliases: ["knowledge satellite"],
    definition: "English alias for 知識衛星",
    scope: "organization",
    locale: "any",
  },
  {
    term: "PhoWhisper",
    aliases: ["pho whisper", "Pho Whisper"],
    definition: "Vietnamese Whisper ASR family",
    scope: "organization",
    locale: "vi",
  },
  {
    term: "Gipformer",
    aliases: ["gip former", "Gip Former"],
    definition: "Compact Vietnamese RNNT ASR model",
    scope: "organization",
    locale: "vi",
  },
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const glossaryRegexCache = new Map<string, RegExp>();

function glossaryRegex(variant: string): RegExp {
  const cached = glossaryRegexCache.get(variant);
  if (cached) {
    cached.lastIndex = 0;
    return cached;
  }
  const compiled = new RegExp(escapeRegExp(variant), "gi");
  glossaryRegexCache.set(variant, compiled);
  return compiled;
}

export function glossaryPromptHints(terms: GlossaryTerm[]): string {
  return terms
    .map((term) => [term.term, ...(term.aliases ?? []), ...(term.phonetic ?? [])].join(" / "))
    .join("; ");
}

export function applyGlossary(
  text: string,
  terms: GlossaryTerm[],
): { text: string; changes: TextChange[]; hits: number } {
  let next = text;
  const changes: TextChange[] = [];
  let hits = 0;

  const sorted = [...terms].sort((a, b) => b.term.length - a.term.length);
  for (const term of sorted) {
    const variants = [...(term.aliases ?? []), ...(term.phonetic ?? [])]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    for (const variant of variants) {
      const re = glossaryRegex(variant);
      next = next.replace(re, (match) => {
        if (match === term.term) return match;
        hits += 1;
        changes.push({
          kind: "glossary",
          before: match,
          after: term.term,
          detail: `Normalized glossary term ${term.term}`,
        });
        return term.term;
      });
    }
  }

  return { text: next, changes, hits };
}

export function parseGlossaryImport(raw: string, format: "json" | "csv"): GlossaryTerm[] {
  if (format === "json") {
    const parsed = JSON.parse(raw) as GlossaryTerm[] | { terms: GlossaryTerm[] };
    const terms = Array.isArray(parsed) ? parsed : parsed.terms;
    return terms.filter((term) => term?.term).map(normalizeTerm);
  }
  const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const rows = lines[0]?.toLowerCase().includes("term") ? lines.slice(1) : lines;
  return rows.map((line) => {
    const [term, aliases = "", phonetic = "", definition = "", scope = "personal"] = splitCsv(line);
    return normalizeTerm({
      term,
      aliases: aliases.split("|").map((item) => item.trim()).filter(Boolean),
      phonetic: phonetic.split("|").map((item) => item.trim()).filter(Boolean),
      definition,
      scope: scope === "organization" ? "organization" : "personal",
    });
  });
}

export function exportGlossary(terms: GlossaryTerm[], format: "json" | "csv"): string {
  if (format === "json") return JSON.stringify({ terms }, null, 2);
  const header = "term,aliases,phonetic,definition,scope";
  const rows = terms.map((term) =>
    [term.term, (term.aliases ?? []).join("|"), (term.phonetic ?? []).join("|"), term.definition ?? "", term.scope ?? "personal"]
      .map(csvEscape)
      .join(","),
  );
  return [header, ...rows].join("\n");
}

function normalizeTerm(term: GlossaryTerm): GlossaryTerm {
  return {
    term: term.term.trim(),
    aliases: term.aliases ?? [],
    phonetic: term.phonetic ?? [],
    definition: term.definition ?? "",
    scope: term.scope === "organization" ? "organization" : "personal",
    locale: term.locale ?? "any",
  };
}

function splitCsv(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      quoted = !quoted;
      continue;
    }
    if (ch === "," && !quoted) {
      cells.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  cells.push(current);
  return cells;
}

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
  return value;
}
