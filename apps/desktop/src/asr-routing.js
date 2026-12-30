function transcribeOrder(mode) {
  if (String(mode || "local-free") === "cloud-turbo") {
    return ["studio", "qwen", "whisper"];
  }
  return ["qwen", "whisper", "studio"];
}

function shouldProbeStudioFirst(mode) {
  return transcribeOrder(mode)[0] === "studio";
}

async function transcribeWithRouting({ mode, studio, qwen, whisper }) {
  const backends = { studio, qwen, whisper };
  const errors = [];
  for (const name of transcribeOrder(mode)) {
    const run = backends[name];
    if (typeof run !== "function") continue;
    try {
      const result = await run();
      if (result?.ok) return { ...result, backend: name };
      errors.push({ backend: name, status: result?.status || 0, error: result?.data?.error || "asr_failed" });
    } catch (error) {
      errors.push({ backend: name, status: 0, error: error instanceof Error ? error.message : "asr_unavailable" });
    }
  }
  const last = errors[errors.length - 1] || {};
  return {
    ok: false,
    status: last.status || 503,
    data: { error: last.error || "asr_unavailable", attempts: errors },
    backend: last.backend || "none",
  };
}

module.exports = {
  transcribeOrder,
  shouldProbeStudioFirst,
  transcribeWithRouting,
};
