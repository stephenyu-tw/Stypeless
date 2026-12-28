import { getIdentity, requireIdentity } from "../../cursor/identity.js";
import { sql } from "./db";

export type AppRole = "admin" | "member" | "auditor";

export interface Viewer {
  sub: string;
  email: string;
  name: string;
  role: AppRole;
  kind: "person" | "key";
  simulated: boolean;
}

type IdentityLike = {
  verified: true;
  sub: string;
  email: string;
  name: string;
  kind: "person" | "key";
  simulated?: boolean;
  appVisibility?: string;
  teamRole?: string;
};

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
  const defaultRole = resolveDefaultRole(identity);
  const existing = await sql<{ app_role: AppRole }>("select app_role from viewers where sub = $1", [identity.sub]);
  const role = existing[0]?.app_role ?? defaultRole;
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

function resolveDefaultRole(identity: IdentityLike): AppRole {
  if (identity.kind === "key") return "member";
  if (identity.appVisibility === "private") return "admin";
  if (identity.teamRole === "admin") return "admin";
  return "member";
}

export function requireRole(viewer: Viewer, roles: AppRole[]): Response | null {
  if (roles.includes(viewer.role)) return null;
  return Response.json({ error: "forbidden" }, { status: 403, headers: { "cache-control": "private, no-store" } });
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "cache-control": "private, no-store" } });
}
