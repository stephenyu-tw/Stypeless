import {
  buildDiff,
  getSample,
  glossaryPromptHints,
  redactPii,
  runPipeline,
  type InferenceMode,
  type KeigoLevel,
  type Lang,
  type ProfileId,
  type SourceLang,
  type VietnameseRegister,
} from "@stypeless/core";
import { maybeLlmPolish } from "@/lib/llm";
import { getCachedProviderHealth } from "@/lib/providers";
import { newId } from "@/lib/ids";
import { sql } from "@/lib/db";
import { json, requireViewer } from "@/lib/session";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getPolicies, listGlossary, writeAudit } from "@/lib/store";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const limited = await enforceRateLimit(viewer.sub, "dictate", 40);
  if (limited) return limited;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return json({ error: "invalid_json" }, 400);

  const sample = typeof body.sampleId === "string" ? getSample(body.sampleId) : undefined;
  const raw = String(sample?.raw ?? body.text ?? "").slice(0, 20000);
  if (!raw.trim()) return json({ error: "empty_transcript" }, 400);

  const policies = await getPolicies();
  const glossary = await listGlossary(viewer);
  const sourceLang = (body.sourceLang as SourceLang) || sample?.lang || "auto";
  const translate = Boolean(body.translate) || Boolean(sample && body.targetLang && body.targetLang !== sample.lang);
  const explicitTarget = body.targetLang as Lang | undefined;
  const targetLang = translate
    ? explicitTarget || sample?.lang || "zh-TW"
    : sourceLang === "auto"
      ? undefined
      : ((explicitTarget && explicitTarget === sourceLang ? explicitTarget : sourceLang) as Lang);
  const options = {
    sourceLang,
    targetLang,
    keigo: (body.keigo as KeigoLevel) || sample?.keigo || (policies.defaultKeigo as KeigoLevel),
    vietnameseRegister: (body.vietnameseRegister as VietnameseRegister) || sample?.vietnameseRegister,
    profile: (body.profile as ProfileId) || sample?.profile || (policies.defaultProfile as ProfileId),
    glossary,
    redactPii: policies.piiRedaction,
    translate,
    structure: true,
  };

  const pipelineStarted = Date.now();
  const result = runPipeline(raw, options);
  let polished = result.polished;
  let llmUsed = false;
  let provider = "rules";
  let mode: InferenceMode = "rules";
  let llmMs = 0;
  const health = await getCachedProviderHealth();
  const wantsLlm = body.useLlm !== false;
  if (wantsLlm) {
    const llmLimited = await enforceRateLimit(viewer.sub, "llm", 15);
    const llmStarted = Date.now();
    if (!llmLimited) {
      const timeoutMs = Math.min(8000, Math.max(1500, Number(body.llmTimeoutMs ?? 3000) || 3000));
      const rulesText = polished;
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      const llm = await Promise.race([
        maybeLlmPolish(polished, {
          ...options,
          glossaryHints: glossaryPromptHints(glossary),
          localOnly: policies.localOnly || body.mode === "local-free",
          mode: (body.mode as InferenceMode | "auto") || "auto",
          timeoutMs,
        }),
        new Promise<{ text: string; used: boolean; provider?: string; mode?: InferenceMode }>((resolve) => {
          timeoutHandle = setTimeout(() => resolve({ text: rulesText, used: false, provider: "rules", mode: "rules" }), timeoutMs);
        }),
      ]).finally(() => {
        if (timeoutHandle) clearTimeout(timeoutHandle);
      });
      llmMs = Date.now() - llmStarted;
      polished = llm.text;
      llmUsed = llm.used;
      provider = llm.provider ?? "rules";
      mode = llm.mode ?? health.mode;
    }
  }

  if (policies.piiRedaction) polished = redactPii(polished).text;

  if (!policies.zeroDataRetention) {
    await sql(
      `insert into dictation_history
       (id, owner_sub, source_lang, target_lang, profile, raw_text, polished_text, word_count, time_saved_seconds, fillers_removed, pii_redacted, zdr)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        newId("dict"),
        viewer.sub,
        result.detectedLang,
        result.targetLang,
        options.profile,
        raw,
        polished,
        result.stats.words,
        result.stats.timeSavedSeconds,
        result.stats.fillersRemoved,
        result.stats.piiRedacted,
        false,
      ],
    );
  }

  await writeAudit(
    viewer,
    "dictate",
    "history",
    policies.zeroDataRetention
      ? `ZDR dictation ${result.detectedLang}->${result.targetLang} words=${result.stats.words}`
      : `Dictation ${result.detectedLang}->${result.targetLang} words=${result.stats.words}`,
  );

  return json({
    ...result,
    polished,
    diff: buildDiff({ ...result, polished }),
    llmUsed,
    provider,
    mode,
    fallbackBanner: health.fallbackBanner,
    zdr: policies.zeroDataRetention,
    glossaryHints: glossaryPromptHints(glossary),
    telemetry: {
      modelWarm: health.localAsr.status === "healthy" || health.localLlm.status === "healthy",
      audioFinalizeMs: Number(body.audioFinalizeMs ?? 0) || 0,
      asrMs: Number(body.asrMs ?? 0) || 0,
      llmMs,
      pasteMs: 0,
      totalStopToPasteMs: Date.now() - pipelineStarted + (Number(body.asrMs ?? 0) || 0),
      llmProvider: provider,
    },
  });
}
