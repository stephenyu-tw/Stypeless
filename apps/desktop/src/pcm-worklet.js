class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.batchSize = 2048;
    this.pending = new Float32Array(this.batchSize);
    this.filled = 0;
    this.capturing = false;
    this.ring = [];
    this.ringSamples = 0;
    this.ringLimit = 4096;
    this.port.onmessage = (event) => {
      const data = event.data || {};
      if (data.cmd === "config" && data.batchSize) {
        this.batchSize = Math.max(1024, Math.min(4096, Number(data.batchSize) || 2048));
        this.pending = new Float32Array(this.batchSize);
        this.filled = 0;
      }
      if (data.cmd === "start") {
        this.capturing = true;
        this.flushRing();
      }
      if (data.cmd === "stop") {
        this.flushPending();
        this.capturing = false;
        this.ring = [];
        this.ringSamples = 0;
        this.port.postMessage({ type: "flush-complete" });
      }
      if (data.cmd === "flush") this.flushPending();
    };
  }

  emit(batch) {
    const copy = batch.slice();
    this.port.postMessage(copy, [copy.buffer]);
  }

  flushPending() {
    if (!this.filled) return;
    this.emit(this.pending.subarray(0, this.filled));
    this.pending = new Float32Array(this.batchSize);
    this.filled = 0;
  }

  pushRing(channel) {
    const copy = channel.slice();
    this.ring.push(copy);
    this.ringSamples += copy.length;
    while (this.ringSamples > this.ringLimit && this.ring.length) {
      const dropped = this.ring.shift();
      this.ringSamples -= dropped.length;
    }
  }

  flushRing() {
    for (const chunk of this.ring) this.pushSamples(chunk);
    this.ring = [];
    this.ringSamples = 0;
  }

  pushSamples(channel) {
    let offset = 0;
    while (offset < channel.length) {
      const take = Math.min(this.batchSize - this.filled, channel.length - offset);
      this.pending.set(channel.subarray(offset, offset + take), this.filled);
      this.filled += take;
      offset += take;
      if (this.filled === this.batchSize) {
        this.emit(this.pending);
        this.pending = new Float32Array(this.batchSize);
        this.filled = 0;
      }
    }
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel || !channel.length) return true;
    if (!this.capturing) {
      this.pushRing(channel);
      return true;
    }
    this.pushSamples(channel);
    return true;
  }
}

registerProcessor("pcm-capture", PcmCaptureProcessor);
