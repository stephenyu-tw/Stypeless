"use client";

import { useState } from "react";
import { useApp } from "@/components/Providers";

export default function RewritePage() {
  const { tr } = useApp();
  const [selected, setSelected] = useState("我們應該在星期二推出儀表板。不對，改成星期三下午三點，並通知設計團隊。");
  const [instruction, setInstruction] = useState("改成條列並翻成英文");
  const [output, setOutput] = useState("");

  async function run() {
    const response = await fetch("/api/rewrite", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ selected, instruction, targetLang: "en", profile: "notion" }),
    });
    const data = await response.json();
    setOutput(data.polished ?? data.error ?? "");
  }

  return (
    <div>
      <div className="topbar"><h1>{tr("rewrite")}</h1></div>
      <div className="grid-2">
        <section className="card">
          <label>{tr("selected")}<textarea value={selected} onChange={(event) => setSelected(event.target.value)} /></label>
          <label>{tr("instruction")}<textarea value={instruction} onChange={(event) => setInstruction(event.target.value)} /></label>
          <button className="btn primary" onClick={run}>{tr("runRewrite")}</button>
        </section>
        <section className="card">
          <h2>{tr("output")}</h2>
          <p style={{ whiteSpace: "pre-wrap" }}>{output}</p>
        </section>
      </div>
    </div>
  );
}
