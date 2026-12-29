import { afterEach, describe, expect, it, vi } from "vitest";
import { maybeLlmPolish } from "../src/lib/llm";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("LLM PII masking", () => {
  it("does not mask phone numbers when redactPii is false", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ message: { content: "我的電話是0912345678" } }), { status: 200 }));
    const result = await maybeLlmPolish("我的電話是0912345678", {
      sourceLang: "zh-TW",
      targetLang: "zh-TW",
      glossaryHints: "",
      localOnly: true,
      redactPii: false,
    });
    expect(result.text).toContain("0912345678");
    expect(result.text).not.toContain("********78");
  });

  it("masks phone numbers only when redactPii is explicitly true", async () => {
    let seen = "";
    vi.stubGlobal("fetch", async (_input: RequestInfo | URL, init?: RequestInit) => {
      seen = String(init?.body ?? "");
      return new Response(JSON.stringify({ message: { content: "ok" } }), { status: 200 });
    });
    await maybeLlmPolish("我的電話是0912345678", {
      sourceLang: "zh-TW",
      targetLang: "zh-TW",
      glossaryHints: "",
      localOnly: true,
      redactPii: true,
    });
    expect(seen).not.toContain("0912345678");
  });
});
