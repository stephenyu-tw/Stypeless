import { afterEach, describe, expect, it, vi } from "vitest";
import { transcribeAudio } from "../src/lib/providers";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("empty ASR transcripts", () => {
  it("treats a successful empty transcript as silence instead of falling through", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      seen.push(url);
      if (url.includes("/inference") || url.includes("/audio/transcriptions")) {
        return new Response(JSON.stringify({ text: "" }), { status: 200 });
      }
      return new Response("no", { status: 404 });
    });
    const result = await transcribeAudio(new Blob(["wav"], { type: "audio/wav" }), "en", "local-free");
    expect(result.text).toBe("");
    expect(result.provider).not.toBe("none");
    expect(seen.filter((url) => url.includes("api.groq.com") || url.includes("api.openai.com"))).toHaveLength(0);
  });
});
