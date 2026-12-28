"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/Providers";
import { UI_LANGS } from "@/lib/i18n";

type CatalogModel = { id: string; name: string; notes: string; ollamaTag?: string; ramGbMin: number; role: string };
type Health = {
  mode: string;
  fallbackBanner: string | null;
  localAsr: { status: string; name: string; latencyMs: number | null };
  localLlm: { status: string; name: string; latencyMs: number | null };
  recommended: { tier: string; asr: CatalogModel; llm: CatalogModel };
  catalog: { asr: CatalogModel[]; llm: CatalogModel[] };
};

export default function SettingsPage() {
  const { tr, viewer, theme, setTheme, lang, setLang } = useApp();
  const [health, setHealth] = useState<Health | null>(null);
  const [tab, setTab] = useState<"local" | "cloud">("local");

  useEffect(() => {
    fetch("/api/providers/health")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => data && setHealth(data))
      .catch(() => undefined);
  }, []);

  return (
    <div>
      <div className="topbar"><h1>{tr("settings")}</h1></div>
      <div className="row" style={{ marginBottom: 16 }}>
        <button className={`btn ${tab === "local" ? "primary" : ""}`} onClick={() => setTab("local")}>{tr("localFree")}</button>
        <button className={`btn ${tab === "cloud" ? "primary" : ""}`} onClick={() => setTab("cloud")}>{tr("cloudTurbo")}</button>
      </div>

      {tab === "local" && (
        <section className="card">
          <h2>{tr("onboarding")}</h2>
          {health?.fallbackBanner && <p className="banner">{tr("fallback")}</p>}
          <p>{tr("asrHealth")}: {health?.localAsr.name} · {health?.localAsr.status === "healthy" ? tr("healthy") : health?.localAsr.status === "degraded" ? tr("degraded") : tr("unreachable")} {health?.localAsr.latencyMs != null ? `(${health.localAsr.latencyMs} ms)` : ""}</p>
          <p>{tr("llmHealth")}: {health?.localLlm.name} · {health?.localLlm.status === "healthy" ? tr("healthy") : health?.localLlm.status === "degraded" ? tr("degraded") : tr("unreachable")} {health?.localLlm.latencyMs != null ? `(${health.localLlm.latencyMs} ms)` : ""}</p>
          <p>{tr("hardware")}: {health?.recommended.tier} · ASR {health?.recommended.asr.name} · LLM {health?.recommended.llm.ollamaTag ?? health?.recommended.llm.name}</p>
          <p className="muted">macOS / Linux: <code>bash scripts/setup-local.sh</code></p>
          <p className="muted">Windows: <code>powershell -File scripts/setup-local.ps1</code></p>
          <h3>{tr("asrPresets")}</h3>
          <ul>
            {(health?.catalog.asr ?? []).map((item) => (
              <li key={item.id}><strong>{item.name}</strong> · {item.role} · {item.notes}</li>
            ))}
          </ul>
          <h3>{tr("llmPresets")}</h3>
          <ul>
            {(health?.catalog.llm ?? []).map((item) => (
              <li key={item.id}><strong>{item.ollamaTag ?? item.name}</strong> · {item.role} · ≥{item.ramGbMin} GB · {item.notes}</li>
            ))}
          </ul>
        </section>
      )}

      {tab === "cloud" && (
        <section className="card">
          <h2>{tr("cloudTurbo")}</h2>
          <p className="muted">Paste GROQ_API_KEY, OPENAI_API_KEY, or ANTHROPIC_API_KEY into the server environment or desktop settings. Keys stay on this machine and are never committed.</p>
        </section>
      )}

      <section className="card" style={{ marginTop: 16 }}>
        <p>{viewer?.name} · {viewer?.email}</p>
        <p>{tr("role")}: {viewer?.role}</p>
        {viewer?.simulated && <p className="banner">{tr("simulated")}</p>}
        <div className="row">
          <button className="btn" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{tr("theme")}</button>
          <label>
            {tr("uiLanguage")}
            <select value={lang} onChange={(event) => setLang(event.target.value as typeof lang)}>
              {UI_LANGS.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </label>
        </div>
        <p className="muted">Desktop companion: global hotkey dictation lives in apps/desktop. Self-hosting docs are in README.md.</p>
      </section>
    </div>
  );
}
