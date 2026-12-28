import { buildDiff, rewriteSelection, type Lang, type ProfileId } from "@stypeless/core";
import { json, requireViewer } from "@/lib/session";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getPolicies, listGlossary, writeAudit } from "@/lib/store";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const limited = await enforceRateLimit(viewer.sub, "rewrite", 40);
  if (limited) return limited;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const selected = String(body?.selected ?? "").slice(0, 20000);
  const instruction = String(body?.instruction ?? "").slice(0, 2000);
  if (!selected.trim() || !instruction.trim()) return json({ error: "missing_fields" }, 400);

  const policies = await getPolicies();
  const glossary = await listGlossary(viewer);
  const result = rewriteSelection(selected, instruction, {
    sourceLang: (body?.sourceLang as Lang) || "auto",
    targetLang: (body?.targetLang as Lang) || "zh-TW",
    profile: (body?.profile as ProfileId) || "notion",
    glossary,
    redactPii: policies.piiRedaction,
  });
  await writeAudit(viewer, "rewrite", "selection", policies.zeroDataRetention ? "ZDR rewrite" : instruction.slice(0, 200));
  return json({ ...result, diff: buildDiff(result) });
}
