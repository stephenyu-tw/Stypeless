import { getIdentity, requireIdentity } from "../../cursor/identity.js";
import { sql } from "./db";
import { defaultRoleFor, type AppRole, type IdentityLike } from "./roles";

export type { AppRole, IdentityLike };
export { defaultRoleFor };

export interface Viewer {
  sub: string;
  email: string;
  name: string;
  role: AppRole;
  kind: "person" | "key";
  simulated: boolean;
}

export async function requireViewer(request: Request): Promise<Viewer | Response> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  return upsertViewer(identity as IdentityLike);
}

export async function optionalViewer(request: Request): Promise<Viewer | null> {
  const identity = await getIdentity(request);
  if (!identity.verified) return null;
  return upsertViewer(identity as IdentityLike);
}

async function upsertViewer(identity: IdentityLike): Promise<Viewer> {
  const existing = await sql<{ app_role: AppRole }>("select app_role from viewers where sub = $1", [identity.sub]);
  const adminRows = await sql<{ count: string }>("select count(*)::text as count from viewers where app_role = 'admin'");
  const adminExists = Number(adminRows[0]?.count ?? 0) > 0;
  const role = existing[0]?.app_role ?? defaultRoleFor(identity, adminExists);
  await sql(
    `insert into viewers (sub, email, name, app_role)
     values ($1, $2, $3, $4)
     on conflict (sub) do update set email = excluded.email, name = excluded.name, updated_at = now()`,
    [identity.sub, identity.email ?? "", identity.name ?? "", role],
  );
  return {
    sub: identity.sub,
    email: identity.email ?? "",
    name: identity.name || identity.email || "Viewer",
    role,
    kind: identity.kind,
    simulated: Boolean(identity.simulated),
  };
}

export function requireRole(viewer: Viewer, roles: AppRole[]): Response | null {
  if (roles.includes(viewer.role)) return null;
  return Response.json({ error: "forbidden" }, { status: 403, headers: { "cache-control": "private, no-store" } });
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "cache-control": "private, no-store" } });
}
