import { redactPii, type InferenceMode, type PipelineOptions } from "@stypeless/core";
import { routePolish } from "./providers";

export async function maybeLlmPolish(
  text: string,
  options: PipelineOptions & { glossaryHints: string; localOnly: boolean; mode?: InferenceMode | "auto" },
): Promise<{ text: string; used: boolean; provider?: string; mode?: InferenceMode }> {
  const redacted = redactPii(text).text;
  const result = await routePolish(redacted, options);
  return { text: result.text, used: result.used, provider: result.provider, mode: result.mode };
}
