"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/Providers";

export default function HistoryPage() {
  const { tr } = useApp();
  const [items, setItems] = useState<Array<Record<string, string>>>([]);
  const [zdr, setZdr] = useState(false);

  useEffect(() => {
    fetch("/api/history")
      .then((res) => res.json())
      .then((data) => {
        setItems(data.items ?? []);
        setZdr(Boolean(data.zdr));
      })
      .catch(() => undefined);
  }, []);

  return (
    <div>
      <div className="topbar"><h1>{tr("history")}</h1></div>
      <section className="card">
        {zdr || items.length === 0 ? <p className="muted">{tr("noHistory")}</p> : (
          <table className="table">
            <thead><tr><th>When</th><th>Lang</th><th>Polished</th></tr></thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>{String(item.created_at)}</td>
                  <td>{item.source_lang} → {item.target_lang}</td>
                  <td>{item.polished_text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
