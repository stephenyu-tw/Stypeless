import { json, requireRole, requireViewer } from "@/lib/session";
import { getPolicies, updatePolicies, writeAudit } from "@/lib/store";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  return json(await getPolicies());
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const denied = requireRole(viewer, ["admin"]);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return json({ error: "invalid_json" }, 400);
  const policies = await updatePolicies({
    zeroDataRetention: typeof body.zeroDataRetention === "boolean" ? body.zeroDataRetention : undefined,
    piiRedaction: typeof body.piiRedaction === "boolean" ? body.piiRedaction : undefined,
    localOnly: typeof body.localOnly === "boolean" ? body.localOnly : undefined,
    defaultKeigo: typeof body.defaultKeigo === "string" ? body.defaultKeigo : undefined,
    defaultProfile: typeof body.defaultProfile === "string" ? body.defaultProfile : undefined,
  });
  await writeAudit(viewer, "policies.update", "policies", JSON.stringify(policies));
  return json(policies);
}
