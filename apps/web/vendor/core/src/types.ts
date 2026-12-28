export type Lang = "zh-TW" | "ja" | "en";
export type SourceLang = Lang | "auto";
export type KeigoLevel = "casual" | "polite" | "business";
export type ProfileId = "slack" | "email" | "notion" | "vscode" | "line" | "custom";
export type GlossaryScope = "personal" | "organization";

export interface GlossaryTerm {
  id?: string;
  term: string;
  aliases?: string[];
  phonetic?: string[];
  definition?: string;
  scope?: GlossaryScope;
  locale?: Lang | "any";
}

export interface ProfileRules {
  id: ProfileId;
  name: string;
  tone: "casual" | "neutral" | "formal";
  useMarkdown: boolean;
  preferBullets: boolean;
  sentencePunctuation: boolean;
  codeComments: boolean;
  maxLineLength?: number;
}

export interface PipelineOptions {
  sourceLang?: SourceLang;
  targetLang?: Lang;
  keigo?: KeigoLevel;
  profile?: ProfileId;
  customProfile?: Partial<ProfileRules>;
  glossary?: GlossaryTerm[];
  redactPii?: boolean;
  translate?: boolean;
  structure?: boolean;
  removeFillers?: boolean;
  resolveCorrections?: boolean;
  normalizeZhTw?: boolean;
}

export interface StageTrace {
  id: string;
  label: string;
  input: string;
  output: string;
  durationMs: number;
  notes?: string[];
}

export type ChangeKind = "filler" | "correction" | "pii" | "glossary" | "normalize" | "structure" | "translate" | "keigo" | "profile";

export interface TextChange {
  kind: ChangeKind;
  before: string;
  after: string;
  detail?: string;
}

export interface PipelineStats {
  words: number;
  characters: number;
  fillersRemoved: number;
  correctionsApplied: number;
  piiRedacted: number;
  glossaryHits: number;
  estimatedSpeakSeconds: number;
  estimatedTypeSeconds: number;
  timeSavedSeconds: number;
}

export interface PipelineResult {
  raw: string;
  polished: string;
  detectedLang: Lang;
  targetLang: Lang;
  stages: StageTrace[];
  changes: TextChange[];
  stats: PipelineStats;
  latencyMs: Record<string, number>;
  totalMs: number;
}

export interface SampleScenario {
  id: string;
  title: Record<Lang, string>;
  lang: Lang;
  profile: ProfileId;
  keigo?: KeigoLevel;
  raw: string;
  expectedHighlights: string[];
  translationTargets?: Partial<Record<Lang, string>>;
}

export interface PiiMatch {
  kind: "email" | "phone" | "credit_card" | "api_key" | "tw_national_id";
  value: string;
  start: number;
  end: number;
  masked: string;
}

export interface DiffToken {
  type: "equal" | "removed" | "added" | "changed";
  text: string;
  kind?: ChangeKind;
}
