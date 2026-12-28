export interface LatencyTelemetry {
  modelWarm: boolean;
  audioFinalizeMs: number;
  asrMs: number;
  llmMs: number;
  pasteMs: number;
  totalStopToPasteMs: number;
  asrProvider?: string;
  llmProvider?: string;
}

export function emptyLatency(partial: Partial<LatencyTelemetry> = {}): LatencyTelemetry {
  return {
    modelWarm: false,
    audioFinalizeMs: 0,
    asrMs: 0,
    llmMs: 0,
    pasteMs: 0,
    totalStopToPasteMs: 0,
    ...partial,
  };
}

export function finishLatency(
  started: number,
  partial: Partial<LatencyTelemetry>,
): LatencyTelemetry {
  const totalStopToPasteMs = Math.max(0, Date.now() - started);
  return emptyLatency({ ...partial, totalStopToPasteMs });
}

export function formatLatency(telemetry: LatencyTelemetry): string {
  return [
    `modelWarm=${telemetry.modelWarm}`,
    `audioFinalizeMs=${telemetry.audioFinalizeMs}`,
    `asrMs=${telemetry.asrMs}`,
    `llmMs=${telemetry.llmMs}`,
    `pasteMs=${telemetry.pasteMs}`,
    `totalStopToPasteMs=${telemetry.totalStopToPasteMs}`,
  ].join(" ");
}
