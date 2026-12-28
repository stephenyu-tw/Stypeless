"use client";

import { useEffect, useRef, useState } from "react";
import { SAMPLE_CARDS } from "@/lib/samples-ui";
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
};
type Health = {
  mode: string;
  fallbackBanner: string | null;
  localAsr: { status: string; latencyMs: number | null; name: string };
  localLlm: { status: string; latencyMs: number | null; name: string };
};

const SPEECH_LANG: Record<Lang, string> = { "zh-TW": "zh-TW", ja: "ja-JP", en: "en-US", vi: "vi-VN" };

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
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const audioRef = useRef<{ stream: MediaStream; ctx: AudioContext } | null>(null);

  useEffect(() => {
    fetch("/api/providers/health")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => data && setHealth(data))
      .catch(() => undefined);
    return () => stopAll();
  }, []);

  async function polish(text: string, sampleId?: string) {
    await polishSample(sampleId, targetLang, text);
  }

  async function polishSample(sampleId: string | undefined, outputLang: Lang, text = "") {
    setError("");
    const response = await fetch("/api/dictate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        text,
        sampleId,
        sourceLang: sampleId ? undefined : sourceLang,
        targetLang: outputLang,
        profile: sampleId ? SAMPLE_CARDS.find((item) => item.id === sampleId)?.profile : profile,
        keigo: sampleId ? SAMPLE_CARDS.find((item) => item.id === sampleId)?.keigo ?? keigo : keigo,
        translate: translate || Boolean(sampleId && outputLang !== SAMPLE_CARDS.find((item) => item.id === sampleId)?.lang),
        mode,
        useLlm: true,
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
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Speech) {
      setError("Web Speech API is unavailable in this browser. Use a sample scenario.");
      return;
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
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

    const recognition = new Speech();
    recognition.lang = SPEECH_LANG[sourceLang === "auto" ? (lang === "en" || lang === "ja" || lang === "vi" ? lang : "zh-TW") : sourceLang];
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let transcript = "";
      for (let i = 0; i < event.results.length; i += 1) transcript += event.results[i][0].transcript;
      setRaw(transcript);
      setVad(true);
    };
    recognition.onerror = () => setVad(false);
    recognition.start();
    recognitionRef.current = recognition;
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
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    audioRef.current?.stream.getTracks().forEach((track) => track.stop());
    audioRef.current?.ctx.close().catch(() => undefined);
    audioRef.current = null;
    setAnalyser(null);
    setListening(false);
    setVad(false);
  }

  async function stopAndPolish() {
    const text = raw;
    stopAll();
    if (text.trim()) await polish(text);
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
          </section>
        </div>
      )}
    </div>
  );
}

declare global {
  interface Window {
    SpeechRecognition?: typeof SpeechRecognition;
    webkitSpeechRecognition?: typeof SpeechRecognition;
  }
}
