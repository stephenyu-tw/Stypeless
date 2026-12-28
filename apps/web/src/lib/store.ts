import {
  DEFAULT_GLOSSARY,
  exportGlossary,
  parseGlossaryImport,
  type GlossaryTerm,
} from "@stypeless/core";
import { sql } from "./db";
import { newId } from "./ids";
import { canEditGlossaryRow } from "./glossary-auth";
import type { Viewer } from "./session";

export interface Policies {
  zeroDataRetention: boolean;
  piiRedaction: boolean;
  localOnly: boolean;
  defaultKeigo: string;
  defaultProfile: string;
}

export async function getPolicies(): Promise<Policies> {
  const rows = await sql<{
    zero_data_retention: boolean;
    pii_redaction: boolean;
    local_only: boolean;
    default_keigo: string;
    default_profile: string;
  }>("select * from policies where id = 1");
  const row = rows[0];
  return {
    zeroDataRetention: Boolean(row?.zero_data_retention),
    piiRedaction: row?.pii_redaction !== false,
    localOnly: Boolean(row?.local_only),
    defaultKeigo: row?.default_keigo ?? "polite",
    defaultProfile: row?.default_profile ?? "slack",
  };
}

export async function updatePolicies(patch: Partial<Policies>): Promise<Policies> {
  const current = await getPolicies();
  const next = { ...current, ...patch };
  await sql(
    `update policies set zero_data_retention = $1, pii_redaction = $2, local_only = $3,
     default_keigo = $4, default_profile = $5, updated_at = now() where id = 1`,
    [next.zeroDataRetention, next.piiRedaction, next.localOnly, next.defaultKeigo, next.defaultProfile],
  );
  return next;
}

export async function listGlossary(viewer: Viewer): Promise<GlossaryTerm[]> {
  const rows = await sql<{
    id: string;
    scope: "personal" | "organization";
    term: string;
    aliases: string;
    phonetic: string;
    definition: string;
    locale: GlossaryTerm["locale"];
    owner_sub: string | null;
  }>(
    `select * from glossary_terms
     where scope = 'organization' or owner_sub = $1
     order by scope desc, term asc`,
    [viewer.sub],
  );
  if (!rows.length) return DEFAULT_GLOSSARY;
  return rows.map((row) => ({
    id: row.id,
    term: row.term,
    aliases: safeJson(row.aliases),
    phonetic: safeJson(row.phonetic),
    definition: row.definition,
    scope: row.scope,
    locale: row.locale,
  }));
}

export async function upsertGlossaryTerm(viewer: Viewer, term: GlossaryTerm): Promise<GlossaryTerm> {
  const requestedId = term.id?.trim();
  if (requestedId) {
    const existing = await sql<{ id: string; owner_sub: string | null; scope: string }>(
      "select id, owner_sub, scope from glossary_terms where id = $1",
      [requestedId],
    );
    const row = existing[0];
    if (row && !canEditGlossaryRow(viewer, row)) {
      throw new Error("forbidden_glossary_term");
    }
  }

  const scope = term.scope === "organization" && viewer.role === "admin" ? "organization" : "personal";
  const id = requestedId || newId("term");
  const written = await sql<{ id: string }>(
    `insert into glossary_terms (id, owner_sub, scope, term, aliases, phonetic, definition, locale)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict (id) do update set term = excluded.term, aliases = excluded.aliases, phonetic = excluded.phonetic,
       definition = excluded.definition, locale = excluded.locale, scope = excluded.scope, owner_sub = excluded.owner_sub
     where $9 = 'admin' or (glossary_terms.scope = 'personal' and glossary_terms.owner_sub = $10)
     returning id`,
    [
      id,
      scope === "organization" ? null : viewer.sub,
      scope,
      term.term,
      JSON.stringify(term.aliases ?? []),
      JSON.stringify(term.phonetic ?? []),
      term.definition ?? "",
      term.locale ?? "any",
      viewer.role,
      viewer.sub,
    ],
  );
  if (!written[0]) throw new Error("forbidden_glossary_term");
  return { ...term, id, scope };
}

export async function deleteGlossaryTerm(viewer: Viewer, id: string): Promise<void> {
  if (viewer.role === "admin") {
    await sql("delete from glossary_terms where id = $1", [id]);
    return;
  }
  await sql("delete from glossary_terms where id = $1 and owner_sub = $2", [id, viewer.sub]);
}

export async function importGlossary(viewer: Viewer, raw: string, format: "json" | "csv"): Promise<number> {
  const terms = parseGlossaryImport(raw, format);
  for (const term of terms) {
    await upsertGlossaryTerm(viewer, { ...term, id: undefined });
  }
  return terms.length;
}

export async function exportGlossaryFor(viewer: Viewer, format: "json" | "csv"): Promise<string> {
  return exportGlossary(await listGlossary(viewer), format);
}

export async function writeAudit(viewer: Viewer, action: string, resource: string, detail: string): Promise<void> {
  await sql(
    `insert into audit_logs (id, actor_sub, actor_email, action, resource, detail)
     values ($1, $2, $3, $4, $5, $6)`,
    [newId("audit"), viewer.sub, viewer.email, action, resource, detail.slice(0, 2000)],
  );
}

export async function listAudit(filters: { q?: string; action?: string }): Promise<unknown[]> {
  const q = `%${filters.q ?? ""}%`;
  if (filters.action) {
    return sql(
      `select * from audit_logs where action = $1 and (detail ilike $2 or actor_email ilike $2 or resource ilike $2)
       order by created_at desc limit 300`,
      [filters.action, q],
    );
  }
  return sql(
    `select * from audit_logs where detail ilike $1 or actor_email ilike $1 or resource ilike $1 or action ilike $1
     order by created_at desc limit 300`,
    [q],
  );
}

function safeJson(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}
