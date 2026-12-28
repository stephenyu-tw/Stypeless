import { afterEach, describe, expect, it, vi } from "vitest";
import { getProviderHealth, routePolish, transcribeAudio } from "../src/lib/providers";

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.GROQ_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
});

describe("local provider health and routing", () => {
  it("reports local-free mode when Ollama and local ASR respond", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("11434") || url.includes("8000") || url.includes("8178") || url.includes("/models") || url.includes("/api/tags") || url.includes("/health")) {
        return new Response(JSON.stringify({ models: [] }), { status: 200 });
      }
      return new Response("no", { status: 503 });
    });
    const health = await getProviderHealth(16);
    expect(health.mode).toBe("local-free");
    expect(health.localAsr.status).not.toBe("unreachable");
    expect(health.localLlm.status).toBe("healthy");
    expect(health.fallbackBanner).toBeNull();
    expect(health.recommended.asr.id).toBe("qwen3-asr-1.7b");
  });

  it("falls back to the rule engine banner when nothing is running", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("offline");
    });
    const health = await getProviderHealth(8);
    expect(health.mode).toBe("rules");
    expect(health.fallbackBanner).toMatch(/setup-local/);
  });

  it("uses Groq cloud turbo when local servers are down and a key is set", async () => {
    process.env.GROQ_API_KEY = "test-groq-key";
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("api.groq.com") && url.includes("chat/completions")) {
        return new Response(JSON.stringify({ choices: [{ message: { content: "Ship on Thursday." } }] }), { status: 200 });
      }
      throw new Error("offline");
    });
    const health = await getProviderHealth();
    expect(health.mode).toBe("cloud-turbo");
    const polished = await routePolish("um ship on thursday", {
      sourceLang: "en",
      targetLang: "en",
      glossaryHints: "",
      localOnly: false,
      mode: "cloud-turbo",
    });
    expect(polished.used).toBe(true);
    expect(polished.provider).toBe("groq");
    expect(polished.text).toContain("Thursday");
  });

  it("transcribes through a local OpenAI-compatible ASR endpoint", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/audio/transcriptions")) {
        return new Response(JSON.stringify({ text: "xin chào anh chị" }), { status: 200 });
      }
      return new Response("no", { status: 404 });
    });
    const blob = new Blob(["fake-audio"], { type: "audio/webm" });
    const result = await transcribeAudio(blob, "vi", "local-free");
    expect(result.text).toContain("xin chào");
    expect(result.mode).toBe("local-free");
  });
});
