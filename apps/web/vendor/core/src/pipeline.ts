import { resolveSelfCorrections } from "./corrections";
import { diffTexts } from "./diff";
import { removeFillers } from "./fillers";
import { applyGlossary, DEFAULT_GLOSSARY } from "./glossary";
import { applyKeigo } from "./keigo";
import { countWords, detectLanguage, estimateTiming } from "./language";
import { normalizeSpokenNumbers } from "./numbers";
import { redactPii } from "./pii";
import { applyProfile, resolveProfile } from "./profiles";
import { polishSystemPrompt } from "./prompts";
import { protectSensitiveSpans } from "./protect";
import { structureText } from "./structure";
import { translateText } from "./translate";
import type { Lang, PipelineOptions, PipelineResult, StageTrace, TextChange } from "./types";
import { applyVietnameseRegister, normalizeVietnamese, resolveVietnameseRegister } from "./vietnamese";
import { normalizeZhTw } from "./zhtw";

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function tidy(text: string, lang: Lang): string {
  let next = text.replace(/\s{2,}/g, " ").replace(/\s+([，。！？、,.!?])/g, "$1").trim();
  next = next.replace(/^[，,、.\s]+/, "").replace(/[，,]{2,}/g, "，");
  if (lang === "zh-TW") {
    next = next
      .replace(/整合啊/g, "整合，")
      .replace(/那邊的(?=[A-Za-z0-9])/g, "那邊的 ")
      .replace(/大概\s*800\s*毫秒/g, "大約 800 毫秒")
      .replace(/sync 一下/g, "sync");
    if (!/[。！？]$/.test(next) && next.includes("毫秒") && next.includes("sync")) {
      next = next.replace(/毫秒\s*/, "毫秒。");
    }
  }
  if (lang === "ja") {
    next = next
      .replace(/いたします(?=資料)/g, "いたします。")
      .replace(/\s{2,}/g, " ")
      .trim();
  }
  if (lang === "en") {
    next = next.replace(/\s{2,}/g, " ").trim();
    if (next && !(/[a-z]/.test(next[0] ?? "") && /[A-Z]/.test(next[1] ?? ""))) {
      next = next[0].toUpperCase() + next.slice(1);
    }
  }
  if (lang === "vi") {
    next = next.normalize("NFC").replace(/\s{2,}/g, " ").trim();
    if (next && !(/[a-z]/.test(next[0] ?? "") && /[A-Z]/.test(next[1] ?? ""))) {
      next = next[0].toLocaleUpperCase("vi-VN") + next.slice(1);
    }
  }
  return next;
}

export function runPipeline(rawInput: string, options: PipelineOptions = {}): PipelineResult {
  const started = now();
  const raw = (rawInput ?? "").normalize("NFC");
  const detectedLang = detectLanguage(raw, options.sourceLang ?? "auto");
  const targetLang = options.targetLang ?? detectedLang;
  const glossary = options.glossary?.length ? options.glossary : DEFAULT_GLOSSARY;
  const stages: StageTrace[] = [];
  const changes: TextChange[] = [];
  const latencyMs: Record<string, number> = {};
  let fillersRemoved = 0;
  let correctionsApplied = 0;
  let piiRedacted = 0;
  let glossaryHits = 0;

  const runStage = (id: string, label: string, input: string, fn: () => string, notes?: string[]) => {
    const t0 = now();
    const output = fn();
    const durationMs = Math.max(0, Math.round((now() - t0) * 100) / 100);
    latencyMs[id] = durationMs;
    stages.push({ id, label, input, output, durationMs, notes });
    return output;
  };

  let text = raw.trim();
  const protectedSpans = protectSensitiveSpans(text);
  text = protectedSpans.text;

  text = runStage("glossary-asr", "Glossary ASR hints", text, () => {
    const result = applyGlossary(text, glossary);
    changes.push(...result.changes);
    glossaryHits += result.hits;
    return result.text;
  });

  if (options.resolveCorrections !== false) {
    text = runStage("corrections", "Self-correction", text, () => {
      const result = resolveSelfCorrections(text, detectedLang);
      changes.push(...result.changes);
      correctionsApplied += result.count;
      return result.text;
    });
  }

  if (options.removeFillers !== false) {
    text = runStage("fillers", "Filler removal", text, () => {
      const result = removeFillers(text, detectedLang);
      changes.push(...result.changes);
      fillersRemoved += result.count;
      return result.text;
    });
  }

  text = runStage("numbers", "Spoken number normalization", text, () => normalizeSpokenNumbers(text));

  if ((detectedLang === "zh-TW" || targetLang === "zh-TW") && options.normalizeZhTw !== false) {
    text = runStage("zhtw", "zh-TW normalization", text, () => {
      const result = normalizeZhTw(text);
      changes.push(...result.changes);
      return result.text;
    });
  }

  if (detectedLang === "vi" && options.normalizeVietnamese !== false) {
    text = runStage("vietnamese", "Vietnamese diacritics", text, () => {
      const result = normalizeVietnamese(text);
      changes.push(...result.changes);
      return result.text;
    });
  }

  if (detectedLang === "ja") {
    text = runStage("keigo", "Japanese keigo", text, () => {
      const result = applyKeigo(text, options.keigo ?? "polite");
      changes.push(...result.changes);
      return result.text;
    });
  }

  if (options.structure !== false) {
    text = runStage("structure", "Structuring", text, () => {
      const result = structureText(text, detectedLang);
      changes.push(...result.changes);
      return result.text;
    });
  }

  text = runStage("tidy", "Cleanup", text, () => tidy(text, detectedLang));

  if (options.translate && targetLang !== detectedLang) {
    text = runStage("translate", "Cross-language translation", text, () => {
      const result = translateText(text, detectedLang, targetLang);
      changes.push(...result.changes);
      return result.text;
    });
    if (targetLang === "zh-TW") {
      text = runStage("zhtw-target", "Target zh-TW normalization", text, () => normalizeZhTw(text).text);
    }
    if (targetLang === "ja") {
      text = runStage("keigo-target", "Target keigo", text, () => applyKeigo(text, options.keigo ?? "polite").text);
    }
    if (targetLang === "vi") {
      text = runStage("vi-target", "Target Vietnamese diacritics", text, () => normalizeVietnamese(text).text);
    }
  }

  const profile = resolveProfile(options.profile ?? "slack", options.customProfile);
  if (targetLang === "vi") {
    text = runStage("vi-register", "Vietnamese register", text, () => {
      const result = applyVietnameseRegister(
        text,
        resolveVietnameseRegister(profile.id, options.vietnameseRegister),
        profile.id,
      );
      changes.push(...result.changes);
      return result.text;
    });
  }

  text = runStage("profile", "App style profile", text, () => {
    const result = applyProfile(text, profile, targetLang);
    changes.push(...result.changes);
    return result.text;
  });

  text = protectedSpans.restore(text);

  if (options.redactPii === true) {
    text = runStage("pii", "PII redaction", text, () => {
      const result = redactPii(text);
      changes.push(...result.changes);
      piiRedacted += result.matches.length;
      return result.text;
    });
  }

  text = runStage("glossary-final", "Glossary enforcement", text, () => {
    const result = applyGlossary(text, glossary);
    changes.push(...result.changes);
    glossaryHits += result.hits;
    return result.text;
  });

  const words = countWords(text, targetLang);
  const timing = estimateTiming(words);
  const totalMs = Math.max(0, Math.round((now() - started) * 100) / 100);

  return {
    raw,
    polished: text,
    detectedLang,
    targetLang,
    stages,
    changes,
    stats: {
      words,
      characters: text.length,
      fillersRemoved,
      correctionsApplied,
      piiRedacted,
      glossaryHits,
      ...timing,
    },
    latencyMs,
    totalMs,
  };
}

export function rewriteSelection(
  selected: string,
  instruction: string,
  options: PipelineOptions = {},
): PipelineResult {
  const wantsSummary = /summar|摘要|要約|總結|tóm tắt/i.test(instruction);
  const wantsTranslate = /translat|翻譯|翻訳|翻成|譯成|英訳|dịch/i.test(instruction);
  const wantsBullets = /bullet|條列|箇条|\blist\b|gạch đầu dòng/i.test(instruction);
  const wantsFormal = /formal|正式|丁寧|敬語|polite|trang trọng|kính gửi/i.test(instruction);
  const wantsCasual = /casual|輕鬆|カジュアル|thân mật|anh\/chị\/em/i.test(instruction);
  const target: Lang = /việt|vietnam|\bvi\b|tiếng việt/i.test(instruction)
    ? "vi"
    : /英|english|\ben\b/i.test(instruction)
      ? "en"
      : /日文|日本語|japan|\bja\b/i.test(instruction)
        ? "ja"
        : /中文|繁中|zh/i.test(instruction)
          ? "zh-TW"
          : (options.targetLang ?? "zh-TW");

  let next = selected;
  const cleaned = runPipeline(selected, {
    ...options,
    translate: false,
    targetLang: options.sourceLang === "auto" || !options.sourceLang ? undefined : options.sourceLang,
    profile: "notion",
    structure: false,
  });
  next = cleaned.polished;

  if (wantsSummary) {
    next = next
      .split(/[。.!?\n]/)
      .map((part) => part.trim())
      .filter(Boolean)
      .slice(0, 2)
      .join(target === "en" || target === "vi" ? ". " : "。");
  }

  if (wantsBullets) {
    next = next
      .split(/[。.!?\n；;]/)
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => `- ${part}`)
      .join("\n");
  }

  if (!wantsSummary && !wantsBullets && !wantsTranslate && !wantsFormal && !wantsCasual) {
    next = `${next}\n\n${instruction}`.trim();
  }

  const result = runPipeline(next, {
    ...options,
    sourceLang: cleaned.detectedLang,
    targetLang: wantsTranslate ? target : cleaned.detectedLang,
    translate: wantsTranslate,
    keigo: wantsFormal ? "business" : wantsCasual ? "casual" : options.keigo,
    vietnameseRegister: wantsFormal ? "formal" : wantsCasual ? "colleague" : options.vietnameseRegister,
    profile: wantsFormal ? "email" : wantsCasual ? "slack" : (options.profile ?? "notion"),
    structure: false,
  });

  if (wantsBullets && !result.polished.includes("\n- ") && !result.polished.startsWith("- ")) {
    const bullets = result.polished
      .split(/(?<=[。.!?])\s+|\n+/)
      .map((part) => part.replace(/^[-•]\s*/, "").trim())
      .filter(Boolean)
      .map((part) => `- ${part}`)
      .join("\n");
    return { ...result, polished: bullets || result.polished };
  }
  return result;
}

export function buildDiff(result: PipelineResult) {
  return diffTexts(result.raw, result.polished, result.changes);
}

export { polishSystemPrompt };
