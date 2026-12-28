"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/Providers";

export default function AnalyticsPage() {
  const { tr } = useApp();
  const [data, setData] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    fetch("/api/analytics").then((res) => res.json()).then(setData).catch(() => undefined);
  }, []);

  return (
    <div>
      <div className="topbar"><h1>{tr("analytics")}</h1></div>
      <div className="grid-3">
        <section className="card"><div className="muted">{tr("words")}</div><div className="stat">{String(data?.words ?? 0)}</div></section>
        <section className="card"><div className="muted">{tr("saved")}</div><div className="stat">{String(data?.timeSavedSeconds ?? 0)}s</div></section>
        <section className="card"><div className="muted">Sessions</div><div className="stat">{String(data?.sessions ?? 0)}</div></section>
        <section className="card"><div className="muted">{tr("vsPro")}</div><div className="stat">${String(data?.savingsVsPro ?? 0)}</div></section>
        <section className="card"><div className="muted">{tr("vsUltra")}</div><div className="stat">${String(data?.savingsVsUltra ?? 0)}</div></section>
        <section className="card"><div className="muted">{tr("fillers")}</div><div className="stat">{String(data?.fillersRemoved ?? 0)}</div></section>
      </div>
      <section className="card" style={{ marginTop: 16 }}>
        <h2>Language mix</h2>
        <pre>{JSON.stringify(data?.languageMix ?? [], null, 2)}</pre>
      </section>
    </div>
  );
}
