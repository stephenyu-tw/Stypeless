import { afterEach, describe, expect, it, vi } from "vitest";
import { getWarmupSnapshot, resetWarmupSnapshot, warmupLocalModels } from "../src/lib/warmup";
import { emptyLatency, finishLatency, formatLatency } from "../src/lib/latency";
import { transcribeAudio } from "../src/lib/providers";

afterEach(() => {
  vi.unstubAllGlobals();
  resetWarmupSnapshot();
});

describe("local model warmup lifecycle", () => {
  it("starts cold and becomes warm after ASR and Ollama respond", async () => {
    expect(getWarmupSnapshot().asr).toBe("cold");
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/warmup") || url.includes("/audio/transcriptions") || url.includes("/api/generate")) {
        return new Response(JSON.stringify({ text: "", response: "ok" }), { status: 200 });
      }
      return new Response("no", { status: 404 });
    });
    const snapshot = await warmupLocalModels(true);
    expect(snapshot.asr).toBe("warm");
    expect(snapshot.llm).toBe("warm");
    expect(snapshot.modelWarm).toBe(true);
    expect(getWarmupSnapshot().modelWarm).toBe(true);
  });

  it("marks ASR unreachable when no local server is running", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("offline");
    });
    const snapshot = await warmupLocalModels(true);
    expect(snapshot.modelWarm).toBe(false);
    expect(snapshot.asr).toBe("unreachable");
  });
});

describe("latency telemetry", () => {
  it("records the required stop-to-paste fields", () => {
    const started = Date.now() - 25;
    const telemetry = finishLatency(started, {
      modelWarm: true,
      audioFinalizeMs: 4,
      asrMs: 11,
      llmMs: 7,
      pasteMs: 3,
    });
    expect(telemetry.modelWarm).toBe(true);
    expect(telemetry.totalStopToPasteMs).toBeGreaterThanOrEqual(25);
    expect(formatLatency(telemetry)).toContain("totalStopToPasteMs=");
    expect(emptyLatency().asrMs).toBe(0);
  });
});

describe("local transcription warm flag", () => {
  it("reports modelWarm when a local ASR endpoint returns text", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      if (String(input).includes("/audio/transcriptions")) {
        return new Response(JSON.stringify({ text: "hello from warm asr" }), { status: 200 });
      }
      return new Response("no", { status: 404 });
    });
    const result = await transcribeAudio(new Blob(["fake-audio-bytes-that-are-long-enough"], { type: "audio/webm" }), "en", "local-free");
    expect(result.modelWarm).toBe(true);
    expect(result.text).toContain("warm asr");
  });
});
