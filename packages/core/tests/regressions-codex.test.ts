import { describe, expect, it } from "vitest";
import { detectLanguage, findPii, runPipeline } from "../src/index";

describe("Codex reproduced post-processing regressions", () => {
  it("normalizes NFD Vietnamese before language detection and filler cleanup", () => {
    const nfd = "ừm thì là họp với team design".normalize("NFD");
    expect(detectLanguage(nfd)).toBe("vi");
    const result = runPipeline(nfd, { sourceLang: "auto", profile: "slack" });
    expect(result.detectedLang).toBe("vi");
    expect(result.polished.normalize("NFC")).toMatch(/họp|team design/i);
  });

  it("protects URLs, decimals, thousands separators, identifiers, and dotfiles", () => {
    const raw = "see https://example.com/a?x=1.5 and 1,000元 and my_like_function and .env 檔案";
    const result = runPipeline(raw, { sourceLang: "zh-TW", profile: "slack" });
    expect(result.polished).toContain("https://example.com/a?x=1.5");
    expect(result.polished).toContain("1,000元");
    expect(result.polished).toContain("my_like_function");
    expect(result.polished).toContain(".env");
    expect(result.polished).not.toContain("and.env");
  });

  it("converts Taiwan phrasing and does not corrupt everyday zh-TW sentences", () => {
    expect(runPipeline("學習計劃已經完成", { sourceLang: "zh-TW", profile: "slack" }).polished).toContain("計畫");
    expect(runPipeline("這不是我的問題", { sourceLang: "zh-TW", profile: "slack" }).polished).toContain("這不是我的問題");
    expect(runPipeline("法律程序", { sourceLang: "zh-TW", profile: "slack" }).polished).toContain("法律程序");
    expect(runPipeline("法律程序", { sourceLang: "zh-TW", profile: "slack" }).polished).not.toContain("法律程式");
    expect(runPipeline("第一天上班", { sourceLang: "zh-TW", profile: "slack" }).polished).toContain("第一天上班");
    expect(runPipeline("第一天上班", { sourceLang: "zh-TW", profile: "slack" }).polished).not.toMatch(/^1\./);
  });

  it("does not corrupt ordinary English sentences", () => {
    expect(runPipeline("I like this product", { sourceLang: "en", profile: "slack" }).polished).toMatch(/like this product/i);
    expect(runPipeline("I'm sorry I missed the meeting", { sourceLang: "en", profile: "slack" }).polished).toMatch(/sorry I missed the meeting/i);
    expect(runPipeline("wait a second please", { sourceLang: "en", profile: "slack" }).polished.toLowerCase()).toContain("wait a second please");
    expect(runPipeline("what kind of file", { sourceLang: "en", profile: "slack" }).polished.toLowerCase()).toContain("what kind of file");
  });

  it("keeps Japanese demonstratives, casual します, and idempotent business keigo", () => {
    expect(runPipeline("あの人は先生です", { sourceLang: "ja", keigo: "polite", profile: "slack" }).polished).toContain("あの人");
    expect(runPipeline("明日確認します", { sourceLang: "ja", keigo: "casual", profile: "slack" }).polished).toContain("確認する");
    expect(runPipeline("明日確認します", { sourceLang: "ja", keigo: "casual", profile: "slack" }).polished).not.toContain("確認しる");
    const once = runPipeline("確認いたします", { sourceLang: "ja", keigo: "business", profile: "slack" }).polished;
    const twice = runPipeline(once, { sourceLang: "ja", keigo: "business", profile: "slack" }).polished;
    expect(once).toContain("確認いたします");
    expect(once).not.toContain("いたいた");
    expect(twice).toBe(once);
  });

  it("does not turn Vietnamese weekdays or negations into lists or truncated sentences", () => {
    expect(runPipeline("thứ hai", { sourceLang: "vi", profile: "slack" }).polished.toLocaleLowerCase("vi-VN")).toContain("thứ hai");
    expect(runPipeline("thứ hai", { sourceLang: "vi", profile: "slack" }).polished).not.toMatch(/^2\./);
    expect(runPipeline("đây không phải lỗi của tôi", { sourceLang: "vi", profile: "slack" }).polished.toLocaleLowerCase("vi-VN")).toContain("không phải");
    const notion = runPipeline("xin chào anh", { sourceLang: "vi", profile: "notion" }).polished;
    expect(notion.endsWith("。")).toBe(false);
  });

  it("leaves PII masking off unless explicitly enabled", () => {
    const raw = "call 0912-345-678 or mail ada@example.com";
    const open = runPipeline(raw, { sourceLang: "en", profile: "slack" });
    expect(open.polished).toContain("0912-345-678");
    expect(open.polished).toContain("ada@example.com");
    const masked = runPipeline(raw, { sourceLang: "en", profile: "slack", redactPii: true });
    expect(masked.polished).not.toContain("ada@example.com");
  });
});

describe("performance guards", () => {
  it("keeps 20k-character PII and correction scans well under a few hundred milliseconds", () => {
    const blob = `${"這不是我的問題。".repeat(800)} wait a second please ${"a".repeat(4000)}`;
    findPii(blob);
    runPipeline(blob.slice(0, 20000), { sourceLang: "zh-TW", profile: "slack" });
    const started = Date.now();
    findPii(blob);
    runPipeline(blob.slice(0, 20000), { sourceLang: "zh-TW", profile: "slack" });
    expect(Date.now() - started).toBeLessThan(400);
  });

  it("finishes 20k-character adversarial correction and PII inputs in under 50ms", () => {
    runPipeline("warmup", { sourceLang: "en", profile: "slack" });
    const dots = ".".repeat(20000);
    const dotted = "a.".repeat(10000);
    runPipeline(dots, { sourceLang: "en", profile: "slack" });
    findPii(dotted);
    const samples = [0, 1, 2].map(() => {
      const started = Date.now();
      runPipeline(dots, { sourceLang: "en", profile: "slack" });
      findPii(dotted);
      return Date.now() - started;
    });
    expect(Math.min(...samples)).toBeLessThan(50);
  });

  it("finishes 4,000-character adversarial protect, correction, and PII scans in under 50ms", () => {
    runPipeline("預熱", { sourceLang: "zh-TW", profile: "slack" });
    runPipeline("warmup", { sourceLang: "en", profile: "slack" });
    const samples = [
      "a".repeat(4000),
      ".".repeat(4000),
      "a.".repeat(2000),
      "嗯".repeat(4000),
      `${"sk-".repeat(200)}${"A".repeat(3400)}`,
      `${"http://".repeat(200)}${"x".repeat(2600)}`,
      "09".repeat(2000),
    ];
    for (const sample of samples) {
      findPii(sample);
      runPipeline(sample, { sourceLang: "zh-TW", profile: "slack" });
      runPipeline(sample, { sourceLang: "en", profile: "slack" });
      let started = Date.now();
      findPii(sample);
      expect(Date.now() - started).toBeLessThan(50);
      started = Date.now();
      runPipeline(sample, { sourceLang: "zh-TW", profile: "slack" });
      expect(Date.now() - started).toBeLessThan(50);
      started = Date.now();
      runPipeline(sample, { sourceLang: "en", profile: "slack" });
      expect(Date.now() - started).toBeLessThan(50);
    }
  });
});

describe("pre-merge text edge cases", () => {
  it("does not translate English when targetLang is zh-TW and translate is false", () => {
    const result = runPipeline("Ship the dashboard on Thursday", {
      sourceLang: "en",
      targetLang: "zh-TW",
      translate: false,
      profile: "slack",
    });
    expect(result.polished.toLowerCase()).toContain("thursday");
    expect(result.stages.some((stage) => stage.id === "translate")).toBe(false);
  });

  it("keeps Vietnamese version numbers and brand casing", () => {
    expect(runPipeline("phiên bản 3.14.2", { sourceLang: "vi", profile: "slack" }).polished).toContain("3.14.2");
    expect(runPipeline("iPhone is ready", { sourceLang: "en", profile: "slack" }).polished).toContain("iPhone");
  });

  it("does not treat a literal §§0§§ token as a protected placeholder", () => {
    const result = runPipeline("keep §§0§§ and https://example.com/a?x=1.5", { sourceLang: "en", profile: "slack" });
    expect(result.polished).toContain("§§0§§");
    expect(result.polished).toContain("https://example.com/a?x=1.5");
  });
});
