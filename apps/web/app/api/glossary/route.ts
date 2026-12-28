import type { GlossaryTerm } from "@stypeless/core";
import { json, requireRole, requireViewer } from "@/lib/session";
import { deleteGlossaryTerm, exportGlossaryFor, importGlossary, listGlossary, upsertGlossaryTerm, writeAudit } from "@/lib/store";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const url = new URL(request.url);
  const format = url.searchParams.get("export");
  if (format === "json" || format === "csv") {
    const body = await exportGlossaryFor(viewer, format);
    return new Response(body, {
      headers: {
        "content-type": format === "json" ? "application/json" : "text/csv",
        "content-disposition": `attachment; filename="stypeless-glossary.${format}"`,
        "cache-control": "private, no-store",
      },
    });
  }
  return json({ terms: await listGlossary(viewer) });
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return json({ error: "invalid_json" }, 400);

  if (typeof body.importRaw === "string") {
    const format = body.format === "csv" ? "csv" : "json";
    if (body.importRaw.length > 200_000) return json({ error: "import_too_large" }, 413);
    const count = await importGlossary(viewer, body.importRaw, format);
    await writeAudit(viewer, "glossary.import", "glossary", `Imported ${count} terms`);
    return json({ imported: count, terms: await listGlossary(viewer) });
  }

  const term = body.term as GlossaryTerm | undefined;
  if (!term?.term) return json({ error: "missing_term" }, 400);
  if (term.scope === "organization") {
    const denied = requireRole(viewer, ["admin"]);
    if (denied) return denied;
  }
  try {
    const saved = await upsertGlossaryTerm(viewer, term);
    await writeAudit(viewer, "glossary.upsert", "glossary", saved.term);
    return json({ term: saved });
  } catch (error) {
    if (error instanceof Error && error.message === "forbidden_glossary_term") {
      return json({ error: "forbidden" }, 403);
    }
    throw error;
  }
}

export async function DELETE(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return json({ error: "missing_id" }, 400);
  await deleteGlossaryTerm(viewer, id);
  await writeAudit(viewer, "glossary.delete", "glossary", id);
  return json({ ok: true });
}
