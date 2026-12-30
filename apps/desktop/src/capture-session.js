(function (root) {
  function createCaptureSink() {
    let accepting = false;
    let flushing = false;
    let chunks = [];

    return {
      start() {
        accepting = true;
        flushing = false;
        chunks = [];
      },
      beginFlush() {
        flushing = true;
      },
      accept(chunk) {
        if (!accepting && !flushing) return false;
        chunks.push(chunk);
        return true;
      },
      finishFlush() {
        flushing = false;
        accepting = false;
        return chunks.slice();
      },
      snapshot() {
        return chunks.slice();
      },
      get accepting() {
        return accepting;
      },
      get flushing() {
        return flushing;
      },
    };
  }

  function simulateWorkletCapture(totalSamples, options = {}) {
    const batchSize = Number(options.batchSize) || 2048;
    const quantum = Number(options.quantum) || 128;
    const sink = options.sink || createCaptureSink();
    const pending = [];
    let filled = 0;
    sink.start();

    function emit(batch) {
      sink.accept(batch);
    }

    function pushQuantum(count) {
      const chunk = new Float32Array(count);
      for (let i = 0; i < count; i += 1) chunk[i] = 0.05;
      let offset = 0;
      while (offset < chunk.length) {
        const take = Math.min(batchSize - filled, chunk.length - offset);
        for (let i = 0; i < take; i += 1) pending.push(chunk[offset + i]);
        filled += take;
        offset += take;
        if (filled === batchSize) {
          emit(Float32Array.from(pending));
          pending.length = 0;
          filled = 0;
        }
      }
    }

    let remaining = Math.max(0, Number(totalSamples) || 0);
    while (remaining > 0) {
      const count = Math.min(quantum, remaining);
      pushQuantum(count);
      remaining -= count;
    }

    sink.beginFlush();
    if (options.dropTailBeforeFlush) {
      sink.finishFlush();
      return { chunks: sink.snapshot(), samples: sink.snapshot().reduce((sum, chunk) => sum + chunk.length, 0) };
    }
    if (filled) emit(Float32Array.from(pending));
    const chunks = sink.finishFlush();
    return {
      chunks,
      samples: chunks.reduce((sum, chunk) => sum + chunk.length, 0),
    };
  }

  function createChunkCursor(gate) {
    let sentChunks = 0;
    return {
      reset() {
        sentChunks = 0;
      },
      value() {
        return sentChunks;
      },
      commit(generation, endIdx, ok) {
        if (!ok) return sentChunks;
        if (gate && typeof gate.isCurrent === "function" && !gate.isCurrent(generation)) return sentChunks;
        sentChunks = Math.max(0, Number(endIdx) || 0);
        return sentChunks;
      },
    };
  }

  function waitForFlush(ackPromise, timeoutMs = 250) {
    let timer;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve({ ok: false, timedOut: true }), timeoutMs);
    });
    return Promise.race([
      Promise.resolve(ackPromise).then(() => ({ ok: true, timedOut: false })),
      timeout,
    ]).finally(() => clearTimeout(timer));
  }

  const api = { createCaptureSink, simulateWorkletCapture, createChunkCursor, waitForFlush };
  root.StypelessCapture = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
