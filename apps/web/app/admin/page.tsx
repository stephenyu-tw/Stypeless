"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/Providers";

export default function AdminPage() {
  const { tr, viewer } = useApp();
  const [policies, setPolicies] = useState({ zeroDataRetention: false, piiRedaction: false, localOnly: false });
  const [preview, setPreview] = useState("Contact ada@example.com or 0912-345-678, id A123456789");
  const [redacted, setRedacted] = useState("");
  const [sso, setSso] = useState({ oidcIssuer: "", oidcClientId: "", samlMetadataUrl: "", scimEnabled: false });
  const isAdmin = viewer?.role === "admin";

  useEffect(() => {
    fetch("/api/policies").then((res) => res.json()).then(setPolicies).catch(() => undefined);
    fetch("/api/sso/config").then((res) => res.ok ? res.json() : null).then((data) => {
      if (!data?.config) return;
      setSso({
        oidcIssuer: data.config.oidc_issuer ?? "",
        oidcClientId: data.config.oidc_client_id ?? "",
        samlMetadataUrl: data.config.saml_metadata_url ?? "",
        scimEnabled: Boolean(data.config.scim_enabled),
      });
    }).catch(() => undefined);
  }, []);

  async function savePolicies() {
    const response = await fetch("/api/policies", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(policies),
    });
    setPolicies(await response.json());
  }

  return (
    <div>
      <div className="topbar"><h1>{tr("admin")}</h1></div>
      {!isAdmin && <p className="banner">{tr("adminOnly")}</p>}
      <div className="grid-2">
        <section className="card">
          <h2>Privacy</h2>
          <div className="toggle"><span>{tr("zdr")}</span><input type="checkbox" checked={policies.zeroDataRetention} onChange={(e) => setPolicies({ ...policies, zeroDataRetention: e.target.checked })} /></div>
          <div className="toggle"><span>{tr("piiPolicy")}</span><input type="checkbox" checked={policies.piiRedaction} onChange={(e) => setPolicies({ ...policies, piiRedaction: e.target.checked })} /></div>
          <div className="toggle"><span>{tr("localOnly")}</span><input type="checkbox" checked={policies.localOnly} onChange={(e) => setPolicies({ ...policies, localOnly: e.target.checked })} /></div>
          <button className="btn primary" disabled={!isAdmin} onClick={savePolicies}>{tr("save")}</button>
        </section>
        <section className="card">
          <h2>{tr("pii")}</h2>
          <textarea value={preview} onChange={(event) => setPreview(event.target.value)} />
          <button className="btn" onClick={async () => {
            const response = await fetch("/api/pii/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: preview }) });
            const data = await response.json();
            setRedacted(data.redacted ?? "");
          }}>Preview</button>
          <p>{redacted}</p>
        </section>
        <section className="card">
          <h2>SSO / SCIM blueprint</h2>
          <label>OIDC issuer<input value={sso.oidcIssuer} onChange={(e) => setSso({ ...sso, oidcIssuer: e.target.value })} /></label>
          <label>OIDC client id<input value={sso.oidcClientId} onChange={(e) => setSso({ ...sso, oidcClientId: e.target.value })} /></label>
          <label>SAML metadata URL<input value={sso.samlMetadataUrl} onChange={(e) => setSso({ ...sso, samlMetadataUrl: e.target.value })} /></label>
          <div className="toggle"><span>SCIM 2.0</span><input type="checkbox" checked={sso.scimEnabled} onChange={(e) => setSso({ ...sso, scimEnabled: e.target.checked })} /></div>
          <button className="btn primary" disabled={!isAdmin} onClick={() => fetch("/api/sso/config", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sso) })}>{tr("save")}</button>
          <p className="muted">SCIM Users: /api/scim/v2/Users · OIDC callback and SAML ACS are ready to wire in self-hosted deployments. Published access uses Grok Bot sign-in.</p>
        </section>
      </div>
    </div>
  );
}
