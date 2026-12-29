import { json, requireViewer } from "@/lib/session";
import { enforceRateLimit } from "@/lib/rate-limit";
import { transcribeAudio } from "@/lib/providers";
import type { InferenceMode, SourceLang } from "@stypeless/core";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const limited = await enforceRateLimit(viewer.sub, "transcribe", 240);
  if (limited) return limited;

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof Blob) || file.size === 0) return json({ error: "missing_audio" }, 400);
  if (file.size > 12_000_000) return json({ error: "audio_too_large" }, 413);

  const language = (String(form?.get("language") ?? "auto") as SourceLang) || "auto";
  const mode = (String(form?.get("mode") ?? "auto") as InferenceMode | "auto") || "auto";
  const result = await transcribeAudio(file, language, mode);
  if (result.provider === "none") return json({ error: "asr_unavailable", ...result }, 503);
  return json({
    ...result,
    telemetry: {
      modelWarm: result.modelWarm,
      asrMs: result.latencyMs,
    },
  });
}
