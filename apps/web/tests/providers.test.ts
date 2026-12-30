import { afterEach, describe, expect, it, vi } from "vitest";
import { getProviderHealth, routePolish, transcribeAudio, clampPolishTimeoutMs } from "../src/lib/providers";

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

  it("caps Ollama num_predict and keeps later chunks when one chunk fails", async () => {
    const bodies: Array<{ options?: { num_predict?: number }; messages?: Array<{ content?: string }> }> = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/chat")) {
        const body = JSON.parse(String(init?.body || "{}"));
        bodies.push(body);
        const content = body.messages?.[1]?.content || "";
        if (bodies.length === 1) return new Response("no", { status: 500 });
        return new Response(JSON.stringify({ message: { content: `polished:${content.slice(0, 8)}` } }), { status: 200 });
      }
      throw new Error("offline");
    });
    const text = `${"A".repeat(6000)}${"B".repeat(100)}`;
    const polished = await routePolish(text, {
      sourceLang: "en",
      targetLang: "en",
      glossaryHints: "",
      localOnly: true,
      mode: "local-free",
    });
    expect(bodies.length).toBeGreaterThan(1);
    expect(bodies.every((body) => (body.options?.num_predict || 0) <= 4096)).toBe(true);
    expect(polished.used).toBe(true);
    expect(polished.text).toContain("A".repeat(20));
    expect(polished.text).toContain("polished:");
  });

  it("chunks long Anthropic inputs instead of sending one capped request", async () => {
    process.env.ANTHROPIC_API_KEY = "test-anthropic-key";
    const bodies: Array<{ max_tokens?: number; messages?: Array<{ content?: string }> }> = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("api.anthropic.com")) {
        const body = JSON.parse(String(init?.body || "{}"));
        bodies.push(body);
        return new Response(JSON.stringify({ content: [{ text: body.messages?.[0]?.content || "" }] }), { status: 200 });
      }
      throw new Error("offline");
    });
    const text = "word ".repeat(2000);
    const polished = await routePolish(text, {
      sourceLang: "en",
      targetLang: "en",
      glossaryHints: "",
      localOnly: false,
      mode: "cloud-turbo",
    });
    expect(bodies.length).toBeGreaterThan(1);
    expect(bodies.every((body) => (body.max_tokens || 0) <= 4096)).toBe(true);
    expect(polished.provider).toBe("anthropic");
  });

  it("returns the full 10,800-character Chinese polish without truncating chunks", async () => {
    const bodies: Array<{ messages?: Array<{ content?: string }> }> = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/chat")) {
        const body = JSON.parse(String(init?.body || "{}"));
        bodies.push(body);
        return new Response(JSON.stringify({ message: { content: body.messages?.[1]?.content || "" } }), { status: 200 });
      }
      throw new Error("offline");
    });
    const text = "測".repeat(10800);
    const polished = await routePolish(text, {
      sourceLang: "zh-TW",
      targetLang: "zh-TW",
      glossaryHints: "",
      localOnly: true,
      mode: "local-free",
    });
    expect(bodies.length).toBeGreaterThan(1);
    expect(bodies.every((body) => (body.messages?.[1]?.content || "").length <= 2500)).toBe(true);
    expect(polished.text.length).toBe(10800);
    expect(polished.text).toBe(text);
  });

  it("does not glue English words when joining 12,000-character chunks", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/chat")) {
        const body = JSON.parse(String(init?.body || "{}"));
        return new Response(JSON.stringify({ message: { content: String(body.messages?.[1]?.content || "").trim() } }), { status: 200 });
      }
      throw new Error("offline");
    });
    const text = "bravo charlie ".repeat(800).slice(0, 12000);
    const polished = await routePolish(text, {
      sourceLang: "en",
      targetLang: "en",
      glossaryHints: "",
      localOnly: true,
      mode: "local-free",
    });
    expect(polished.text).not.toMatch(/bravocharlie|charliebravo/);
    expect(polished.text).toContain("bravo charlie");
  });

  it("falls back to the original rules text when local LLM polish times out", async () => {
    expect(clampPolishTimeoutMs(3000)).toBe(3000);
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/chat") || url.includes("/chat/completions")) {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(resolve, 5000);
          init?.signal?.addEventListener("abort", () => {
            clearTimeout(timer);
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          });
        });
        return new Response(JSON.stringify({ message: { content: "too late" } }), { status: 200 });
      }
      throw new Error("offline");
    });
    const started = Date.now();
    const polished = await routePolish("規則引擎句子", {
      sourceLang: "zh-TW",
      targetLang: "zh-TW",
      glossaryHints: "",
      localOnly: true,
      mode: "local-free",
      timeoutMs: 1500,
    });
    expect(polished.used).toBe(false);
    expect(polished.provider).toBe("rules");
    expect(polished.text).toBe("規則引擎句子");
    expect(Date.now() - started).toBeLessThan(4000);
  });
});
