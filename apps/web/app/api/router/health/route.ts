import { sql } from "@/lib/db";
import { json, requireRole, requireViewer } from "@/lib/session";
import { getPolicies, writeAudit } from "@/lib/store";
import { assertResolvedEndpoint } from "@/lib/safe-url";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const denied = requireRole(viewer, ["admin"]);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { id?: string } | null;
  if (!body?.id) return json({ error: "missing_id" }, 400);
  const rows = await sql<{ id: string; base_url: string; locality: string }>(
    "select id, base_url, locality from router_endpoints where id = $1",
    [body.id],
  );
  const endpoint = rows[0];
  if (!endpoint) return json({ error: "not_found" }, 404);

  let status = "unreachable";
  if (endpoint.base_url.startsWith("local://")) {
    status = "healthy";
  } else {
    try {
      const policies = await getPolicies();
      const url = await assertResolvedEndpoint(endpoint.base_url, {
        allowLocal: endpoint.locality === "local" || policies.localOnly,
      });
      const probe = new URL("/models", url.origin + (url.pathname.endsWith("/") ? url.pathname : `${url.pathname}/`));
      const response = await fetch(probe, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(4000),
      });
      status = response.ok || response.status === 401 || response.status === 404 ? "reachable" : `http_${response.status}`;
    } catch {
      status = "unreachable";
    }
  }

  await sql("update router_endpoints set last_status = $1, last_checked_at = now() where id = $2", [status, endpoint.id]);
  await writeAudit(viewer, "router.health", "router", `${endpoint.id}:${status}`);
  return json({ id: endpoint.id, status });
}
