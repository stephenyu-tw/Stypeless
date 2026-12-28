import { afterEach, describe, expect, it, vi } from "vitest";
import { getProviderHealth, transcribeAudio } from "../src/lib/providers";
import { concatFloat32, downsampleTo16k, encodePcm16Wav } from "../src/lib/pcm";
import { runPipeline } from "@stypeless/core";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ASR health and adapters", () => {
  it("does not treat HTTP 404 as a healthy local ASR", async () => {
    vi.stubGlobal("fetch", async () => new Response("missing", { status: 404 }));
    const health = await getProviderHealth(16);
    expect(health.localAsr.status).toBe("unreachable");
  });

  it("posts 16 kHz WAV to whisper.cpp /inference with an explicit language", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      seen.push(url);
      if (url.includes("/inference")) {
        const body = init?.body as FormData;
        expect(body.get("language")).toBe("ja");
        expect((body.get("file") as File).name).toBe("speech.wav");
        return new Response(JSON.stringify({ text: "水曜日です" }), { status: 200 });
      }
      return new Response("no", { status: 404 });
    });
    const wav = encodePcm16Wav(new Float32Array(1600));
    const result = await transcribeAudio(wav, "ja", "local-free");
    expect(result.text).toContain("水曜日");
    expect(seen.some((url) => url.includes("/inference"))).toBe(true);
  });
});

describe("PCM helpers", () => {
  it("downsamples and encodes a mono WAV header", async () => {
    const input = new Float32Array(4800).fill(0.1);
    const down = downsampleTo16k(input, 48000);
    expect(down.length).toBe(1600);
    const wav = encodePcm16Wav(concatFloat32([down]));
    const bytes = new Uint8Array(await wav.arrayBuffer());
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe("RIFF");
    expect(wav.type).toBe("audio/wav");
  });
});

describe("auto language without translation", () => {
  it("keeps English output when source is auto and translation is off", () => {
    const result = runPipeline("um ship the dashboard on thursday", {
      sourceLang: "auto",
      profile: "slack",
      translate: false,
    });
    expect(result.detectedLang).toBe("en");
    expect(result.targetLang).toBe("en");
    expect(result.polished.toLowerCase()).toContain("thursday");
    expect(result.stages.some((stage) => stage.id === "translate")).toBe(false);
  });
});
