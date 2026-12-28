import { sql } from "@/lib/db";
import { json, requireRole, requireViewer, type AppRole } from "@/lib/session";
import { writeAudit } from "@/lib/store";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const denied = requireRole(viewer, ["admin"]);
  if (denied) return denied;
  const items = await sql("select sub, email, name, app_role, updated_at from viewers order by updated_at desc");
  return json({ items });
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const denied = requireRole(viewer, ["admin"]);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { sub?: string; role?: AppRole } | null;
  if (!body?.sub || !body.role || !["admin", "member", "auditor"].includes(body.role)) {
    return json({ error: "invalid_role" }, 400);
  }
  await sql("update viewers set app_role = $1, updated_at = now() where sub = $2", [body.role, body.sub]);
  await writeAudit(viewer, "roles.update", "viewers", `${body.sub}:${body.role}`);
  return json({ ok: true });
}
