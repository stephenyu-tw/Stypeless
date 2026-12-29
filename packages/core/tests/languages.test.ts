import { describe, expect, it } from "vitest";
import { runPipeline } from "../src/index";

describe("4-language post-processing", () => {
  it("cleans Traditional Chinese dictation", () => {
    const result = runPipeline("嗯那個就是會議改到星期三下午三點", { sourceLang: "zh-TW", profile: "slack" });
    expect(result.detectedLang).toBe("zh-TW");
    expect(result.polished).toContain("星期三");
    expect(result.polished).not.toMatch(/嗯/);
  });

  it("cleans English dictation", () => {
    const result = runPipeline("um ship the dashboard on thursday", { sourceLang: "en", profile: "email" });
    expect(result.detectedLang).toBe("en");
    expect(result.polished.toLowerCase()).toContain("thursday");
  });

  it("cleans Japanese dictation and keeps keigo intent", () => {
    const result = runPipeline("えーとあの水曜日の午後三時に報告します", { sourceLang: "ja", keigo: "polite", profile: "email" });
    expect(result.detectedLang).toBe("ja");
    expect(result.polished).toContain("水曜日");
  });

  it("cleans Vietnamese dictation and keeps diacritics", () => {
    const result = runPipeline("ừm thì là họp với team design vào thứ Năm", { sourceLang: "vi", profile: "slack" });
    expect(result.detectedLang).toBe("vi");
    expect(result.polished).toMatch(/thứ Năm|Thứ Năm/);
  });
});
