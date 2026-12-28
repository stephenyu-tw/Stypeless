import { sql } from "@/lib/db";
import { newId } from "@/lib/ids";

function unauthorized() {
  return Response.json({ error: "unauthorized" }, { status: 401, headers: { "cache-control": "private, no-store" } });
}

function checkScimAuth(request: Request): boolean {
  const expected = process.env.SCIM_BEARER_TOKEN?.trim() ?? "";
  if (!expected) return false;
  const header = request.headers.get("authorization") ?? "";
  return header === `Bearer ${expected}`;
}

export async function GET(request: Request) {
  if (!checkScimAuth(request)) return unauthorized();
  const rows = await sql("select id, user_name, display_name, active, role from scim_users order by created_at desc");
  return Response.json(
    {
      schemas: ["urn:ietf:params:scim:api:messages:2.0:ListResponse"],
      totalResults: rows.length,
      Resources: rows.map((row) => ({
        schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"],
        id: row.id,
        userName: row.user_name,
        displayName: row.display_name,
        active: row.active,
        roles: [{ value: row.role }],
      })),
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  if (!checkScimAuth(request)) return unauthorized();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const userName = String(body?.userName ?? "").slice(0, 200);
  if (!userName) return Response.json({ error: "invalid_user" }, { status: 400 });
  const id = newId("scim");
  await sql(
    `insert into scim_users (id, user_name, display_name, active, role) values ($1,$2,$3,$4,$5)`,
    [id, userName, String(body?.displayName ?? userName), body?.active !== false, "member"],
  );
  return Response.json(
    { schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"], id, userName, active: true },
    { status: 201, headers: { "cache-control": "private, no-store" } },
  );
}
