"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/Providers";

interface Term {
  id?: string;
  term: string;
  aliases?: string[];
  definition?: string;
  scope?: string;
}

export default function GlossaryPage() {
  const { tr, viewer } = useApp();
  const [terms, setTerms] = useState<Term[]>([]);
  const [loading, setLoading] = useState(true);
  const [term, setTerm] = useState("");
  const [aliases, setAliases] = useState("");
  const [importRaw, setImportRaw] = useState("");

  async function load() {
    const response = await fetch("/api/glossary");
    const data = await response.json();
    setTerms(data.terms ?? []);
    setLoading(false);
  }

  useEffect(() => { load().catch(() => undefined); }, []);

  async function add() {
    await fetch("/api/glossary", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        term: {
          term,
          aliases: aliases.split(",").map((item) => item.trim()).filter(Boolean),
          scope: viewer?.role === "admin" ? "organization" : "personal",
        },
      }),
    });
    setTerm("");
    setAliases("");
    await load();
  }

  return (
    <div>
      <div className="topbar">
        <h1>{tr("glossary")}</h1>
        <div className="row">
          <a className="btn" href="/api/glossary?export=json">{tr("export")} JSON</a>
          <a className="btn" href="/api/glossary?export=csv">{tr("export")} CSV</a>
        </div>
      </div>
      <div className="grid-2">
        <section className="card">
          <label>Term<input value={term} onChange={(event) => setTerm(event.target.value)} /></label>
          <label>Aliases<input value={aliases} onChange={(event) => setAliases(event.target.value)} placeholder="Qwen3 ASR, qwen3 asr" /></label>
          <button className="btn primary" onClick={add}>{tr("glossaryAdd")}</button>
          <label>{tr("import")} JSON/CSV<textarea value={importRaw} onChange={(event) => setImportRaw(event.target.value)} /></label>
          <button className="btn" onClick={async () => {
            await fetch("/api/glossary", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ importRaw, format: importRaw.trim().startsWith("{") || importRaw.trim().startsWith("[") ? "json" : "csv" }),
            });
            await load();
          }}>{tr("import")}</button>
        </section>
        <section className="card">
          {loading && <p className="muted">Loading glossary…</p>}
          <table className="table">
            <thead><tr><th>Term</th><th>Aliases</th><th>Scope</th></tr></thead>
            <tbody>
              {terms.map((item) => (
                <tr key={item.id ?? item.term}>
                  <td>{item.term}</td>
                  <td>{(item.aliases ?? []).join(", ")}</td>
                  <td>{item.scope}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
