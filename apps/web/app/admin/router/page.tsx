"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/Providers";

export default function RouterPage() {
  const { tr, viewer } = useApp();
  const [endpoints, setEndpoints] = useState<Array<Record<string, string>>>([]);
  const [forbidden, setForbidden] = useState(false);

  async function load() {
    const response = await fetch("/api/router");
    if (response.status === 403) {
      setForbidden(true);
      return;
    }
    const data = await response.json();
    setEndpoints(data.endpoints ?? []);
  }

  useEffect(() => { load().catch(() => undefined); }, []);

  return (
    <div>
      <div className="topbar"><h1>{tr("router")}</h1></div>
      {forbidden && <p className="banner">{tr("adminOnly")}</p>}
      <section className="card">
        <table className="table">
          <thead><tr><th>Name</th><th>Model</th><th>URL</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {endpoints.map((item) => (
              <tr key={item.id}>
                <td>{item.name}</td>
                <td>{item.model}</td>
                <td>{item.base_url}</td>
                <td>{item.last_status}</td>
                <td>
                  <button className="btn" disabled={viewer?.role !== "admin"} onClick={async () => {
                    await fetch("/api/router/health", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: item.id }) });
                    await load();
                  }}>{tr("health")}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
