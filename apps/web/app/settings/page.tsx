"use client";

import { useApp } from "@/components/Providers";

export default function SettingsPage() {
  const { tr, viewer, theme, setTheme, lang, setLang } = useApp();
  return (
    <div>
      <div className="topbar"><h1>{tr("settings")}</h1></div>
      <section className="card">
        <p>{viewer?.name} · {viewer?.email}</p>
        <p>{tr("role")}: {viewer?.role}</p>
        {viewer?.simulated && <p className="banner">{tr("simulated")}</p>}
        <div className="row">
          <button className="btn" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{tr("theme")}</button>
          <button className="btn" onClick={() => setLang(lang === "zh-TW" ? "en" : lang === "en" ? "ja" : "zh-TW")}>UI language</button>
        </div>
        <p className="muted">Desktop companion: global hotkey dictation lives in apps/desktop. Self-hosting docs are in README.md.</p>
      </section>
    </div>
  );
}
