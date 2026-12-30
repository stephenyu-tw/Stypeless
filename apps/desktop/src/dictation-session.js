(function (root) {
  function planFinalFlush({ progressiveBusy = false, sentChunks = 0, totalChunks = 0, lastPartial = "" } = {}) {
    const sent = Math.max(0, Number(sentChunks) || 0);
    const total = Math.max(0, Number(totalChunks) || 0);
    if (progressiveBusy) {
      return {
        mode: "full",
        from: 0,
        to: total,
        ignorePartial: true,
        ignoreInFlight: true,
        usePartial: false,
        reason: "in-flight-partial",
      };
    }
    if (sent <= 0) {
      return {
        mode: "full",
        from: 0,
        to: total,
        ignorePartial: false,
        ignoreInFlight: true,
        usePartial: Boolean(lastPartial),
        reason: "no-partial-cursor",
      };
    }
    return {
      mode: "tail",
      from: Math.min(sent, total),
      to: total,
      ignorePartial: false,
      ignoreInFlight: true,
      usePartial: true,
      reason: "unsent-tail",
    };
  }

  function joinFinalTranscript({ plan, lastPartial = "", asrText = "", joinSegments }) {
    const join = typeof joinSegments === "function" ? joinSegments : (left, right) => `${left || ""}${right || ""}`;
    if (!plan || plan.ignorePartial || plan.mode === "full") return String(asrText || lastPartial || "");
    return join(lastPartial, asrText);
  }

  function createSessionGate() {
    let generation = 0;
    return {
      next() {
        generation += 1;
        return generation;
      },
      current() {
        return generation;
      },
      isCurrent(value) {
        return value === generation;
      },
    };
  }

  const api = { planFinalFlush, joinFinalTranscript, createSessionGate };
  root.StypelessSession = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
