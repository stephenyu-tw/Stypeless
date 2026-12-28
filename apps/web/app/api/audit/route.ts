import { json, requireRole, requireViewer } from "@/lib/session";
import { listAudit } from "@/lib/store";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const denied = requireRole(viewer, ["admin", "auditor"]);
  if (denied) return denied;
  const url = new URL(request.url);
  const rows = await listAudit({
    q: url.searchParams.get("q") ?? "",
    action: url.searchParams.get("action") ?? undefined,
  });
  if (url.searchParams.get("export") === "csv") {
    const header = "created_at,actor_email,action,resource,detail";
    const lines = (rows as Array<Record<string, string>>).map((row) =>
      [row.created_at, row.actor_email, row.action, row.resource, row.detail]
        .map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`)
        .join(","),
    );
    return new Response([header, ...lines].join("\n"), {
      headers: {
        "content-type": "text/csv",
        "content-disposition": "attachment; filename=stypeless-audit.csv",
        "cache-control": "private, no-store",
      },
    });
  }
  return json({ items: rows });
}
