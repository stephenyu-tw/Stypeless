import { redactPii, type InferenceMode, type PipelineOptions } from "@stypeless/core";
import { routePolish } from "./providers";

export async function maybeLlmPolish(
  text: string,
  options: PipelineOptions & { glossaryHints: string; localOnly: boolean; mode?: InferenceMode | "auto"; maskPii?: boolean; timeoutMs?: number },
): Promise<{ text: string; used: boolean; provider?: string; mode?: InferenceMode }> {
  const shouldMask = options.redactPii === true || options.maskPii === true;
  const input = shouldMask ? redactPii(text).text : text;
  const result = await routePolish(input, options);
  return { text: result.text, used: result.used, provider: result.provider, mode: result.mode };
}
