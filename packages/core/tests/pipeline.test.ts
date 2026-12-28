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
  polishSystemPrompt,
  recommendLocalModels,
  redactPii,
  rewriteSelection,
  runPipeline,
  SAMPLE_SCENARIOS,
  translationSystemPrompt,
} from "../src/index";

describe("language detection", () => {
  it("detects zh-TW, ja, en, and vi including code-switching", () => {
    expect(detectLanguage("我們這個 sprint 要整合 Qwen3-ASR")).toBe("zh-TW");
    expect(detectLanguage("来週の水曜日に報告します")).toBe("ja");
    expect(detectLanguage("Ship the dashboard on Wednesday")).toBe("en");
    expect(detectLanguage("Chúng ta nên ship dashboard vào thứ Năm lúc 3 giờ chiều")).toBe("vi");
    expect(detectLanguage("ừm thì là họp với team design")).toBe("vi");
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
    expect(result.polished).not.toMatch(/嗯/);
    expect(result.polished).toContain("會議");
    expect(result.stats.correctionsApplied).toBeGreaterThan(0);
  });

  it("cleans Japanese fillers and self-corrections", () => {
    const result = runPipeline(
      "えーとあの来週の火曜日ですねあいや水曜日の午後三時に報告します",
      { sourceLang: "ja", keigo: "polite", profile: "notion" },
    );
    expect(result.polished).toContain("水曜日");
    expect(result.polished).not.toContain("火曜日");
    expect(result.polished).not.toMatch(/えーと/);
  });

  it("cleans English fillers and self-corrections", () => {
    const result = runPipeline(
      "um so like we should uh ship the the dashboard on Tuesday no wait Wednesday at 3pm and you know ping the design team",
      { sourceLang: "en", profile: "notion" },
    );
    expect(result.polished.toLowerCase()).toContain("wednesday");
    expect(result.polished.toLowerCase()).not.toContain("tuesday");
    expect(result.polished.toLowerCase()).not.toMatch(/\b(um|uh|you know)\b/);
    expect(result.polished.toLowerCase()).toContain("like");
    expect(result.polished.toLowerCase()).toContain("dashboard");
  });

  it("cleans Vietnamese fillers, keeps diacritics, and resolves self-corrections", () => {
    const result = runPipeline(
      "ừm thì là chúng ta họp thứ Ba... à không thứ Năm lúc 3 giờ chiều với team design",
      { sourceLang: "vi", profile: "notion" },
    );
    expect(result.detectedLang).toBe("vi");
    expect(result.polished.toLocaleLowerCase("vi-VN")).toContain("thứ năm");
    expect(result.polished.toLocaleLowerCase("vi-VN")).not.toContain("thứ ba");
    expect(result.polished.toLocaleLowerCase("vi-VN")).not.toMatch(/\b(ừm|thì là)\b/);
    expect(result.polished).toMatch(/[ăâêôơưđáàảãạ]/i);
    expect(result.polished).not.toMatch(/vớI|vớ i/);
    expect(result.stats.correctionsApplied).toBeGreaterThan(0);
  });

  it("applies Vietnamese colleague vs formal email register", () => {
    const chat = runPipeline("anh gửi giúp em bản dashboard đã cập nhật", {
      sourceLang: "vi",
      profile: "slack",
    });
    const email = runPipeline("em gửi báo cáo tuần này", {
      sourceLang: "vi",
      profile: "email",
    });
    expect(chat.polished.toLocaleLowerCase("vi-VN")).toContain("dashboard");
    expect(email.polished).toMatch(/Kính gửi/);
    expect(email.polished).toMatch(/Trân trọng/);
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
        vietnameseRegister: sample.vietnameseRegister,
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

  it("translates the Vietnamese sample into English", () => {
    const sample = SAMPLE_SCENARIOS.find((item) => item.id === "vi-standup")!;
    const result = runPipeline(sample.raw, {
      sourceLang: "vi",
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

describe("local model catalog and prompts", () => {
  it("recommends Qwen3-ASR and hardware-tier polish models", () => {
    const laptop = recommendLocalModels(16);
    const flagship = recommendLocalModels(32, "ja");
    expect(laptop.asr.id).toBe("qwen3-asr-1.7b");
    expect(laptop.llm.ollamaTag).toBe("qwen3:8b");
    expect(flagship.llm.ollamaTag).toBe("qwen4:35b-a3b");
    expect(flagship.asrSpecialist?.id).toBe("fun-asr-nano-mlt");
    expect(recommendLocalModels(16, "vi").asrSpecialist?.id).toBe("gipformer-65m");
  });

  it("enforces ultra-localized polish and translation prompts", () => {
    const zh = polishSystemPrompt({ targetLang: "zh-TW", sourceLang: "zh-TW" }, "知識衛星");
    const ja = polishSystemPrompt({ targetLang: "ja", keigo: "business", profile: "email" }, "");
    const vi = polishSystemPrompt({ targetLang: "vi", profile: "email", vietnameseRegister: "formal" }, "");
    const en = polishSystemPrompt({ targetLang: "en" }, "");
    expect(zh).toContain("繁體中文台灣用語");
    expect(zh).toContain("Never emit Simplified Chinese");
    expect(ja).toContain("敬語");
    expect(vi).toContain("diacritic");
    expect(vi).toContain("Kính gửi");
    expect(en).toContain("native business English");
    expect(translationSystemPrompt("vi", "zh-TW")).toContain("Taiwan Traditional Chinese");
  });
});
