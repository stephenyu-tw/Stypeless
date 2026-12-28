import { describe, expect, it } from "vitest";
import {
  applyGlossary,
  containsSimplifiedLeakage,
  DEFAULT_GLOSSARY,
  detectLanguage,
  exportGlossary,
  findPii,
  isValidTaiwanId,
  parseGlossaryImport,
  redactPii,
  rewriteSelection,
  runPipeline,
  SAMPLE_SCENARIOS,
} from "../src/index";

describe("language detection", () => {
  it("detects zh-TW, ja, and en including code-switching", () => {
    expect(detectLanguage("我們這個 sprint 要整合 Qwen3-ASR")).toBe("zh-TW");
    expect(detectLanguage("来週の水曜日に報告します")).toBe("ja");
    expect(detectLanguage("Ship the dashboard on Wednesday")).toBe("en");
  });
});

describe("filler removal and self-correction", () => {
  it("cleans Traditional Chinese fillers and keeps the final intent", () => {
    const result = runPipeline(
      "嗯那個就是會議改到星期二...不對，改成星期三下午三點",
      { sourceLang: "zh-TW", profile: "notion" },
    );
    expect(result.polished).toContain("星期三");
    expect(result.polished).not.toContain("星期二");
    expect(result.polished).not.toMatch(/嗯|那個|就是/);
    expect(result.stats.correctionsApplied).toBeGreaterThan(0);
  });

  it("cleans Japanese fillers and self-corrections", () => {
    const result = runPipeline(
      "えーとあの来週の火曜日ですねあいや水曜日の午後三時に報告します",
      { sourceLang: "ja", keigo: "polite", profile: "notion" },
    );
    expect(result.polished).toContain("水曜日");
    expect(result.polished).not.toContain("火曜日");
    expect(result.polished).not.toMatch(/えーと|あの/);
  });

  it("cleans English fillers and self-corrections", () => {
    const result = runPipeline(
      "um so like we should uh ship the the dashboard on Tuesday no wait Wednesday at 3pm and you know ping the design team",
      { sourceLang: "en", profile: "notion" },
    );
    expect(result.polished.toLowerCase()).toContain("wednesday");
    expect(result.polished.toLowerCase()).not.toContain("tuesday");
    expect(result.polished.toLowerCase()).not.toMatch(/\b(um|uh|like|you know)\b/);
    expect(result.polished.toLowerCase()).toContain("dashboard");
  });
});

describe("zh-TW normalization", () => {
  it("prevents Simplified Chinese leakage", () => {
    const result = runPipeline("这个软件的默认网络信息质量有问题", {
      sourceLang: "zh-TW",
      profile: "notion",
    });
    expect(result.polished).toContain("軟體");
    expect(result.polished).toContain("預設");
    expect(result.polished).toContain("網路");
    expect(result.polished).toContain("資訊");
    expect(containsSimplifiedLeakage(result.polished)).toBe(false);
  });
});

describe("Japanese keigo", () => {
  it("can switch casual, polite, and business registers", () => {
    const casual = runPipeline("資料は準備できています", { sourceLang: "ja", keigo: "casual", profile: "slack" });
    const business = runPipeline("資料は準備できています。報告します", {
      sourceLang: "ja",
      keigo: "business",
      profile: "notion",
    });
    expect(casual.polished.length).toBeGreaterThan(0);
    expect(business.polished).toMatch(/いたし|ございま|報告/);
  });
});

describe("PII redaction", () => {
  it("masks emails, phones, cards, API keys, and Taiwan IDs", () => {
    const id = "A123456789";
    expect(isValidTaiwanId(id)).toBe(true);
    const raw = `Contact ada@example.com or 0912-345-678, card 4111 1111 1111 1111, key sk-abcdefghijklmnopqrstuvwxyz, id ${id}`;
    const { text, matches } = redactPii(raw);
    expect(matches.length).toBeGreaterThanOrEqual(4);
    expect(text).not.toContain("ada@example.com");
    expect(text).not.toContain("4111");
    expect(text).not.toContain("sk-abcdefghijklmnopqrstuvwxyz");
    expect(text).not.toContain(id);
    expect(findPii(raw).some((item) => item.kind === "tw_national_id")).toBe(true);
  });
});

describe("glossary", () => {
  it("enforces canonical terms and round-trips JSON/CSV", () => {
    const result = applyGlossary("請把 Qwen3 ASR 接到知識 衛星 和 Anti Gravity", DEFAULT_GLOSSARY);
    expect(result.text).toContain("Qwen3-ASR");
    expect(result.text).toContain("知識衛星");
    expect(result.text).toContain("Antigravity");

    const json = exportGlossary(DEFAULT_GLOSSARY, "json");
    const csv = exportGlossary(DEFAULT_GLOSSARY, "csv");
    expect(parseGlossaryImport(json, "json")).toHaveLength(DEFAULT_GLOSSARY.length);
    expect(parseGlossaryImport(csv, "csv")[0]?.term).toBe("知識衛星");
  });
});

describe("sample scenarios", () => {
  it("runs every built-in scenario through the pipeline", () => {
    for (const sample of SAMPLE_SCENARIOS) {
      const result = runPipeline(sample.raw, {
        sourceLang: sample.lang,
        profile: sample.profile,
        keigo: sample.keigo,
      });
      expect(result.polished.length).toBeGreaterThan(8);
      for (const highlight of sample.expectedHighlights) {
        expect(result.polished).toContain(highlight);
      }
    }
  });

  it("translates the zh-TW sample into English", () => {
    const sample = SAMPLE_SCENARIOS[0];
    const result = runPipeline(sample.raw, {
      sourceLang: "zh-TW",
      targetLang: "en",
      translate: true,
      profile: "notion",
    });
    expect(result.polished.toLowerCase()).toMatch(/thursday|antigravity|qwen3-asr/);
  });
});

describe("rewrite", () => {
  it("summarizes or bulletizes selected text from a spoken instruction", () => {
    const bullets = rewriteSelection("先修延遲。再補測試。最後更新文件。", "改成條列", {
      sourceLang: "zh-TW",
    });
    expect(bullets.polished).toContain("- ");
  });

  it("rewrites selected text into English bullets and drops the abandoned date", () => {
    const result = rewriteSelection(
      "我們應該在星期二推出儀表板。不對，改成星期三下午三點，並通知設計團隊。",
      "改成條列並翻成英文",
      { sourceLang: "zh-TW", targetLang: "en" },
    );
    expect(result.polished.toLowerCase()).toContain("wednesday");
    expect(result.polished.toLowerCase()).not.toContain("tuesday");
    expect(result.polished).toContain("- ");
  });
});
