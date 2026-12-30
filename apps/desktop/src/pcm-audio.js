(function (root) {
  const DEFAULT_BATCH_SIZE = 2048;
  const DEFAULT_SAMPLE_RATE = 16000;
  const DEFAULT_SILENCE_RMS = 0.012;
  const DEFAULT_PAD_MS = 120;
  const DEFAULT_FRAME_MS = 20;

  function concatFloat32(chunks) {
    const list = Array.isArray(chunks) ? chunks : [];
    const total = list.reduce((sum, chunk) => sum + (chunk?.length || 0), 0);
    const output = new Float32Array(total);
    let offset = 0;
    for (const chunk of list) {
      if (!chunk || !chunk.length) continue;
      output.set(chunk, offset);
      offset += chunk.length;
    }
    return output;
  }

  function createBatcher(batchSize = DEFAULT_BATCH_SIZE) {
    const size = Math.max(1, Number(batchSize) || DEFAULT_BATCH_SIZE);
    let pending = new Float32Array(size);
    let filled = 0;
    const batches = [];

    function push(samples) {
      if (!samples || !samples.length) return batches;
      let offset = 0;
      while (offset < samples.length) {
        const take = Math.min(size - filled, samples.length - offset);
        pending.set(samples.subarray(offset, offset + take), filled);
        filled += take;
        offset += take;
        if (filled === size) {
          batches.push(pending);
          pending = new Float32Array(size);
          filled = 0;
        }
      }
      return batches;
    }

    function flush() {
      if (!filled) return null;
      const tail = pending.slice(0, filled);
      pending = new Float32Array(size);
      filled = 0;
      return tail;
    }

    function reset() {
      pending = new Float32Array(size);
      filled = 0;
      batches.length = 0;
    }

    return {
      batchSize: size,
      push,
      flush,
      reset,
      drain() {
        const ready = batches.splice(0, batches.length);
        const tail = flush();
        if (tail) ready.push(tail);
        return ready;
      },
      pendingLength: () => filled,
    };
  }

  function frameRms(samples, start, end) {
    let sum = 0;
    const from = Math.max(0, start);
    const to = Math.min(samples.length, end);
    const count = Math.max(1, to - from);
    for (let i = from; i < to; i += 1) {
      const value = samples[i] || 0;
      sum += value * value;
    }
    return Math.sqrt(sum / count);
  }

  function trimSilence(samples, options = {}) {
    const input = samples instanceof Float32Array ? samples : new Float32Array(samples || []);
    if (!input.length) {
      return { samples: input, start: 0, end: 0, trimmed: false, silent: true };
    }
    const sampleRate = Number(options.sampleRate) || DEFAULT_SAMPLE_RATE;
    const threshold = Number(options.threshold) > 0 ? Number(options.threshold) : DEFAULT_SILENCE_RMS;
    const padMs = options.padMs == null ? DEFAULT_PAD_MS : Number(options.padMs);
    const frameMs = Number(options.frameMs) > 0 ? Number(options.frameMs) : DEFAULT_FRAME_MS;
    const trimLeading = options.leading !== false;
    const trimTrailing = options.trailing !== false;
    const frame = Math.max(1, Math.round((sampleRate * frameMs) / 1000));
    const pad = Math.max(0, Math.round((sampleRate * padMs) / 1000));

    let firstVoice = -1;
    let lastVoice = -1;
    for (let start = 0; start < input.length; start += frame) {
      const rms = frameRms(input, start, start + frame);
      if (rms >= threshold) {
        if (firstVoice < 0) firstVoice = start;
        lastVoice = Math.min(input.length, start + frame);
      }
    }

    if (firstVoice < 0) {
      return { samples: new Float32Array(0), start: 0, end: 0, trimmed: true, silent: true };
    }

    const start = trimLeading ? Math.max(0, firstVoice - pad) : 0;
    const end = trimTrailing ? Math.min(input.length, lastVoice + pad) : input.length;
    const trimmed = start > 0 || end < input.length;
    return {
      samples: trimmed ? input.slice(start, end) : input,
      start,
      end,
      trimmed,
      silent: false,
    };
  }

  function downsampleTo16k(input, inputRate) {
    if (inputRate === 16000) return input;
    const ratio = inputRate / 16000;
    const length = Math.max(1, Math.floor(input.length / ratio));
    const output = new Float32Array(length);
    for (let i = 0; i < length; i += 1) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      let count = 0;
      for (let j = start; j < end; j += 1) {
        sum += input[j] || 0;
        count += 1;
      }
      output[i] = count ? sum / count : input[start] || 0;
    }
    return output;
  }

  function encodeWav(chunks, inputRate) {
    const merged = concatFloat32(chunks);
    const samples = downsampleTo16k(merged, inputRate || DEFAULT_SAMPLE_RATE);
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);
    const write = (at, text) => {
      for (let i = 0; i < text.length; i += 1) view.setUint8(at + i, text.charCodeAt(i));
    };
    write(0, "RIFF");
    view.setUint32(4, 36 + samples.length * 2, true);
    write(8, "WAVE");
    write(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, 16000, true);
    view.setUint32(28, 32000, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    write(36, "data");
    view.setUint32(40, samples.length * 2, true);
    let at = 44;
    for (let i = 0; i < samples.length; i += 1) {
      const clipped = Math.max(-1, Math.min(1, samples[i] || 0));
      view.setInt16(at, clipped < 0 ? clipped * 0x8000 : clipped * 0x7fff, true);
      at += 2;
    }
    return new Uint8Array(buffer);
  }

  function prepareAsrChunks(chunks, inputRate, options = {}) {
    const merged = concatFloat32(chunks);
    const rate = inputRate || DEFAULT_SAMPLE_RATE;
    const pcm16k = downsampleTo16k(merged, rate);
    const trimmed = trimSilence(pcm16k, { ...options, sampleRate: 16000 });
    return {
      samples: trimmed.samples,
      silent: trimmed.silent,
      trimmed: trimmed.trimmed,
      wav: encodeWav([trimmed.samples], 16000),
    };
  }

  const api = {
    DEFAULT_BATCH_SIZE,
    concatFloat32,
    createBatcher,
    trimSilence,
    downsampleTo16k,
    encodeWav,
    prepareAsrChunks,
  };
  root.StypelessPcm = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
