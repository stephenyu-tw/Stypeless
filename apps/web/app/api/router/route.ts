import { sql } from "@/lib/db";
import { json, requireRole, requireViewer } from "@/lib/session";
import { getPolicies, writeAudit } from "@/lib/store";
import { assertResolvedEndpoint } from "@/lib/safe-url";
import { newId } from "@/lib/ids";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const denied = requireRole(viewer, ["admin", "auditor"]);
  if (denied) return denied;
  const endpoints = await sql("select * from router_endpoints order by locality, name");
  return json({ endpoints, policies: await getPolicies() });
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const denied = requireRole(viewer, ["admin"]);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return json({ error: "invalid_json" }, 400);
  const policies = await getPolicies();
  const locality = body.locality === "local" ? "local" : "cloud";
  if (policies.localOnly && locality !== "local") {
    return json({ error: "local_only_enforced" }, 400);
  }
  const baseUrl = String(body.baseUrl ?? "");
  if (!baseUrl.startsWith("local://")) {
    try {
      await assertResolvedEndpoint(baseUrl, { allowLocal: locality === "local" || policies.localOnly });
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "invalid_endpoint" }, 400);
    }
  }
  const id = String(body.id || newId("ep"));
  await sql(
    `insert into router_endpoints (id, name, kind, base_url, model, locality, enabled)
     values ($1,$2,$3,$4,$5,$6,$7)
     on conflict (id) do update set name = excluded.name, kind = excluded.kind, base_url = excluded.base_url,
       model = excluded.model, locality = excluded.locality, enabled = excluded.enabled`,
    [
      id,
      String(body.name ?? "Endpoint"),
      String(body.kind ?? "llm"),
      baseUrl,
      String(body.model ?? ""),
      locality,
      body.enabled !== false,
    ],
  );
  await writeAudit(viewer, "router.upsert", "router", id);
  return json({ ok: true, id });
}
