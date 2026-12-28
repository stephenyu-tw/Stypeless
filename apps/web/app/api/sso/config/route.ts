import { sql } from "@/lib/db";
import { json, requireRole, requireViewer } from "@/lib/session";
import { writeAudit } from "@/lib/store";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const denied = requireRole(viewer, ["admin", "auditor"]);
  if (denied) return denied;
  const rows = await sql("select oidc_issuer, oidc_client_id, saml_metadata_url, scim_enabled from sso_config where id = 1");
  return json({
    config: rows[0] ?? {},
    endpoints: {
      oidcCallback: "/api/sso/oidc/callback",
      samlAcs: "/api/sso/saml/acs",
      scimUsers: "/api/scim/v2/Users",
    },
    note: "Grok Bot sign-in is the live identity gate for the published app. These OIDC/SAML/SCIM fields are ready-to-wire enterprise blueprints for self-hosted deployments.",
  });
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const denied = requireRole(viewer, ["admin"]);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return json({ error: "invalid_json" }, 400);
  await sql(
    `update sso_config set oidc_issuer = $1, oidc_client_id = $2, saml_metadata_url = $3, scim_enabled = $4, updated_at = now() where id = 1`,
    [
      String(body.oidcIssuer ?? ""),
      String(body.oidcClientId ?? ""),
      String(body.samlMetadataUrl ?? ""),
      Boolean(body.scimEnabled),
    ],
  );
  await writeAudit(viewer, "sso.update", "sso", "Updated SSO/SCIM blueprint");
  return json({ ok: true });
}
