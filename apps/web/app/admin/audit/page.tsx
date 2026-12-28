"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/Providers";

export default function AuditPage() {
  const { tr } = useApp();
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Array<Record<string, string>>>([]);

  async function load(query = q) {
    const response = await fetch(`/api/audit?q=${encodeURIComponent(query)}`);
    const data = await response.json();
    setItems(data.items ?? []);
  }

  useEffect(() => { load("").catch(() => undefined); }, []);

  return (
    <div>
      <div className="topbar">
        <h1>{tr("audit")}</h1>
        <div className="row">
          <input value={q} onChange={(event) => setQ(event.target.value)} placeholder={tr("search")} />
          <button className="btn" onClick={() => load()}>{tr("search")}</button>
          <a className="btn" href="/api/audit?export=csv">{tr("export")} CSV</a>
        </div>
      </div>
      <section className="card">
        <table className="table">
          <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Detail</th></tr></thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>{String(item.created_at)}</td>
                <td>{item.actor_email}</td>
                <td>{item.action}</td>
                <td>{item.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
