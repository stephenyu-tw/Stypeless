"use client";

import { useEffect, useRef, useState } from "react";
import { SAMPLE_CARDS } from "@/lib/samples-ui";
import { concatFloat32, downsampleTo16k, encodePcm16Wav } from "@/lib/pcm";
import { useApp } from "./Providers";
import { Waveform } from "./Waveform";

type Lang = "zh-TW" | "ja" | "en" | "vi";
type DiffToken = { type: "equal" | "removed" | "added" | "changed"; text: string };
type DictateResponse = {
  raw: string;
  polished: string;
  diff: DiffToken[];
  llmUsed: boolean;
  zdr: boolean;
  totalMs: number;
  mode?: string;
  provider?: string;
  fallbackBanner?: string | null;
  stats: { words: number; timeSavedSeconds: number; fillersRemoved: number; piiRedacted: number };
  stages: Array<{ id: string; label: string; durationMs: number }>;
  telemetry?: {
    modelWarm: boolean;
    audioFinalizeMs: number;
    asrMs: number;
    llmMs: number;
    pasteMs: number;
    totalStopToPasteMs: number;
  };
};
type Health = {
  mode: string;
  fallbackBanner: string | null;
  localAsr: { status: string; latencyMs: number | null; name: string };
  localLlm: { status: string; latencyMs: number | null; name: string };
  warmup?: { asr: string; llm: string; modelWarm: boolean; detail: string };
};

function statusLabel(status: string | undefined, tr: (key: "healthy" | "unreachable" | "degraded") => string): string {
  if (status === "healthy") return tr("healthy");
  if (status === "degraded") return tr("degraded");
  if (status === "unreachable") return tr("unreachable");
  return status ?? "…";
}

export function Studio() {
  const { tr, lang } = useApp();
  const [sourceLang, setSourceLang] = useState<Lang | "auto">("auto");
  const [targetLang, setTargetLang] = useState<Lang>("zh-TW");
  const [profile, setProfile] = useState("slack");
  const [keigo, setKeigo] = useState("business");
  const [translate, setTranslate] = useState(false);
  const [mode, setMode] = useState<"local-free" | "cloud-turbo">("local-free");
  const [whisper, setWhisper] = useState(false);
  const [listening, setListening] = useState(false);
  const [vad, setVad] = useState(false);
  const [raw, setRaw] = useState("");
  const [result, setResult] = useState<DictateResponse | null>(null);
  const [error, setError] = useState("");
  const [health, setHealth] = useState<Health | null>(null);
  const [warmupLabel, setWarmupLabel] = useState("warming");
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const audioRef = useRef<{ stream: MediaStream; ctx: AudioContext } | null>(null);
  const workletRef = useRef<AudioWorkletNode | null>(null);
  const pcmRef = useRef<Float32Array[]>([]);
  const progressiveRef = useRef<number | null>(null);
  const partialRef = useRef("");
  const asrMsRef = useRef(0);

  useEffect(() => {
    fetch("/api/providers/health")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => data && setHealth(data))
      .catch(() => undefined);
    fetch("/api/providers/warmup", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        setWarmupLabel(data.modelWarm ? "ASR warm" : data.asr || "cold");
        setHealth((current) => (current ? { ...current, warmup: data } : current));
      })
      .catch(() => setWarmupLabel("cold"));
    return () => stopAll();
  }, []);

  async function polish(text: string, sampleId?: string) {
    await polishSample(sampleId, targetLang, text);
  }

  async function polishSample(sampleId: string | undefined, outputLang: Lang, text = "", extra: Record<string, unknown> = {}) {
    setError("");
    const response = await fetch("/api/dictate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        text,
        sampleId,
        sourceLang: sampleId ? undefined : sourceLang,
        targetLang: sampleId || translate ? outputLang : sourceLang === "auto" ? undefined : sourceLang,
        profile: sampleId ? SAMPLE_CARDS.find((item) => item.id === sampleId)?.profile : profile,
        keigo: sampleId ? SAMPLE_CARDS.find((item) => item.id === sampleId)?.keigo ?? keigo : keigo,
        translate: translate || Boolean(sampleId && outputLang !== SAMPLE_CARDS.find((item) => item.id === sampleId)?.lang),
        mode,
        useLlm: true,
        ...extra,
      }),
    });
    const data = await response.json();
    if (!response.ok) {
      setError(data.error ?? "dictate_failed");
      return;
    }
    setRaw(data.raw);
    setResult(data);
  }

  async function startMic() {
    setError("");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("Microphone permission is required for local dictation.");
      return;
    }
    const ctx = new AudioContext();
    const source = ctx.createMediaStreamSource(stream);
    const gain = ctx.createGain();
    gain.gain.value = whisper ? 2.8 : 1;
    const node = ctx.createAnalyser();
    node.fftSize = 2048;
    source.connect(gain);
    gain.connect(node);
    audioRef.current = { stream, ctx };
    setAnalyser(node);
    pcmRef.current = [];
    partialRef.current = "";
    asrMsRef.current = 0;

    await ctx.resume();
    await ctx.audioWorklet.addModule("/pcm-worklet.js");
    const worklet = new AudioWorkletNode(ctx, "pcm-capture");
    const silent = ctx.createGain();
    silent.gain.value = 0;
    worklet.port.onmessage = (event: MessageEvent<Float32Array>) => {
      pcmRef.current.push(new Float32Array(event.data));
    };
    source.connect(worklet);
    worklet.connect(silent);
    silent.connect(ctx.destination);
    workletRef.current = worklet;

    const transcribePcm = async () => {
      if (!pcmRef.current.length) return "";
      const wav = encodePcm16Wav(downsampleTo16k(concatFloat32(pcmRef.current), ctx.sampleRate));
      const form = new FormData();
      form.set("file", wav, "speech.wav");
      form.set("language", sourceLang);
      form.set("mode", mode);
      const response = await fetch("/api/transcribe", { method: "POST", body: form });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.text) {
        asrMsRef.current = data.latencyMs ?? asrMsRef.current;
        return String(data.text);
      }
      return "";
    };

    progressiveRef.current = window.setInterval(() => {
      transcribePcm()
        .then((text) => {
          if (text) {
            partialRef.current = text;
            setRaw(text);
            setVad(true);
          }
        })
        .catch(() => undefined);
    }, 2500);
    setListening(true);

    const buffer = new Uint8Array(node.frequencyBinCount);
    const tick = () => {
      if (!audioRef.current) return;
      node.getByteTimeDomainData(buffer);
      const rms = Math.sqrt(buffer.reduce((sum, value) => sum + (value - 128) ** 2, 0) / buffer.length);
      setVad(rms > (whisper ? 2.2 : 4));
      requestAnimationFrame(tick);
    };
    tick();
  }

  function stopAll() {
    if (progressiveRef.current) window.clearInterval(progressiveRef.current);
    progressiveRef.current = null;
    workletRef.current?.disconnect();
    workletRef.current = null;
    audioRef.current?.stream.getTracks().forEach((track) => track.stop());
    audioRef.current?.ctx.close().catch(() => undefined);
    audioRef.current = null;
    setAnalyser(null);
    setListening(false);
    setVad(false);
  }

  async function stopAndPolish() {
    const stopStarted = Date.now();
    const sampleRate = audioRef.current?.ctx.sampleRate ?? 48000;
    const wav = pcmRef.current.length
      ? encodePcm16Wav(downsampleTo16k(concatFloat32(pcmRef.current), sampleRate))
      : null;
    const audioFinalizeMs = Date.now() - stopStarted;
    let text = partialRef.current || raw;
    if (wav && wav.size > 44) {
      const form = new FormData();
      form.set("file", wav, "speech.wav");
      form.set("language", sourceLang);
      form.set("mode", mode);
      const response = await fetch("/api/transcribe", { method: "POST", body: form });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.text) {
        text = data.text;
        asrMsRef.current = data.latencyMs ?? asrMsRef.current;
        setRaw(text);
      } else if (partialRef.current) {
        text = partialRef.current;
      }
    }
    stopAll();
    if (text.trim()) {
      await polishSample(undefined, targetLang, text, {
        asrMs: asrMsRef.current,
        audioFinalizeMs,
      });
    }
  }

  const asrOk = health?.localAsr.status === "healthy" || health?.localAsr.status === "degraded";
  const llmOk = health?.localLlm.status === "healthy" || health?.localLlm.status === "degraded";

  return (
    <div>
      <div className="topbar">
        <div>
          <h1>{tr("studio")}</h1>
          <p className="muted">{tr("emptyMic")}</p>
        </div>
        <div className="row">
          <span className={`pill ${asrOk ? "on" : ""}`}>{tr("asrHealth")} {statusLabel(health?.localAsr.status, tr)}</span>
          <span className={`pill ${llmOk ? "on" : ""}`}>{tr("llmHealth")} {statusLabel(health?.localLlm.status, tr)}</span>
          <span className={`pill ${health?.warmup?.modelWarm ? "on" : ""}`}>{tr("warmState")} {warmupLabel}</span>
          <span className={`pill ${vad ? "on" : ""}`}>VAD {vad ? "speech" : "silence"}</span>
          <span className="pill">{listening ? "LIVE" : "IDLE"}</span>
        </div>
      </div>

      {(health?.fallbackBanner || result?.fallbackBanner) && (
        <p className="banner">{tr("fallback")}</p>
      )}

      <div className="grid-2">
        <section className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <button className={`mic ${listening ? "live" : ""}`} onClick={() => (listening ? stopAndPolish() : startMic())}>
              {listening ? tr("stop") : "MIC"}
            </button>
            <label className="row">
              <input type="checkbox" checked={whisper} onChange={(event) => setWhisper(event.target.checked)} />
              {tr("whisper")}
            </label>
          </div>
          <Waveform analyser={analyser} active={listening} />
          <div className="grid-3">
            <label>
              {tr("source")}
              <select value={sourceLang} onChange={(event) => setSourceLang(event.target.value as Lang | "auto")}>
                <option value="auto">Auto</option>
                <option value="zh-TW">繁體中文</option>
                <option value="ja">日本語</option>
                <option value="en">English</option>
                <option value="vi">Tiếng Việt</option>
              </select>
            </label>
            <label>
              {tr("target")}
              <select value={targetLang} onChange={(event) => setTargetLang(event.target.value as Lang)}>
                <option value="zh-TW">繁體中文</option>
                <option value="ja">日本語</option>
                <option value="en">English</option>
                <option value="vi">Tiếng Việt</option>
              </select>
            </label>
            <label>
              {tr("profile")}
              <select value={profile} onChange={(event) => setProfile(event.target.value)}>
                <option value="slack">Slack</option>
                <option value="email">Email / Gmail</option>
                <option value="notion">Notion</option>
                <option value="vscode">VS Code / GitHub PR</option>
                <option value="line">LINE</option>
                <option value="custom">Custom</option>
              </select>
            </label>
            {(sourceLang === "ja" || targetLang === "ja" || sourceLang === "auto") && (
              <label>
                {tr("keigo")}
                <select value={keigo} onChange={(event) => setKeigo(event.target.value)}>
                  <option value="casual">{tr("casual")}</option>
                  <option value="polite">{tr("polite")}</option>
                  <option value="business">{tr("business")}</option>
                </select>
              </label>
            )}
            <label>
              Mode
              <select value={mode} onChange={(event) => setMode(event.target.value as "local-free" | "cloud-turbo")}>
                <option value="local-free">{tr("localFree")}</option>
                <option value="cloud-turbo">{tr("cloudTurbo")}</option>
              </select>
            </label>
            <label className="row">
              <input type="checkbox" checked={translate} onChange={(event) => setTranslate(event.target.checked)} />
              {tr("translate")}
            </label>
          </div>
          <label>
            {tr("raw")}
            <textarea value={raw} onChange={(event) => setRaw(event.target.value)} />
          </label>
          <div className="row">
            <button className="btn primary" onClick={() => polish(raw)}>{tr("polish")}</button>
            {result && (
              <button className="btn" onClick={() => navigator.clipboard.writeText(result.polished)}>{tr("copy")}</button>
            )}
          </div>
          {error && <p className="muted">{error}</p>}
        </section>

        <section className="card">
          <h2>{tr("sample")}</h2>
          <div className="grid-3" style={{ gridTemplateColumns: "1fr" }}>
            {SAMPLE_CARDS.map((sample) => (
              <button
                key={sample.id}
                className="sample"
                onClick={() => {
                  setSourceLang(sample.lang);
                  setProfile(sample.profile);
                  if ("keigo" in sample && sample.keigo) setKeigo(sample.keigo);
                  if (!translate) setTargetLang(sample.lang);
                  polishSample(sample.id, translate ? targetLang : sample.lang);
                }}
              >
                <strong>{sample.title[lang]}</strong>
                <div className="muted">{sample.raw}</div>
              </button>
            ))}
          </div>
        </section>
      </div>

      {result && (
        <div className="grid-2" style={{ marginTop: 16 }}>
          <section className="card">
            <h2>{tr("raw")}</h2>
            <p>{result.raw}</p>
            <h2>{tr("output")}</h2>
            <p style={{ whiteSpace: "pre-wrap" }}>{result.polished}</p>
            <h3>Diff</h3>
            <p className="diff">
              {result.diff.map((token, index) => (
                <span key={index} className={token.type === "equal" ? "" : token.type}>
                  {token.text}
                  {index < result.diff.length - 1 && /\S$/.test(token.text) && /^\S/.test(result.diff[index + 1]?.text ?? "") ? " " : ""}
                </span>
              ))}
            </p>
          </section>
          <section className="card">
            <div className="grid-3">
              <div><div className="muted">{tr("words")}</div><div className="stat">{result.stats.words}</div></div>
              <div><div className="muted">{tr("saved")}</div><div className="stat">{result.stats.timeSavedSeconds}s</div></div>
              <div><div className="muted">{tr("fillers")}</div><div className="stat">{result.stats.fillersRemoved}</div></div>
            </div>
            <h3>{tr("latency")}</h3>
            <table className="table">
              <tbody>
                {result.stages.map((stage) => (
                  <tr key={stage.id}>
                    <td>{stage.label}</td>
                    <td>{stage.durationMs} ms</td>
                  </tr>
                ))}
                <tr>
                  <td>Total</td>
                  <td>{result.totalMs} ms</td>
                </tr>
              </tbody>
            </table>
            <p className="muted">{tr("pii")}: {result.stats.piiRedacted} · ZDR: {result.zdr ? "on" : "off"} · {result.mode ?? "rules"} / {result.provider ?? "rules"}</p>
            {result.telemetry && (
              <p className="muted">
                modelWarm={String(result.telemetry.modelWarm)} · asr {result.telemetry.asrMs} ms · llm {result.telemetry.llmMs} ms · stop→paste {result.telemetry.totalStopToPasteMs} ms
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
