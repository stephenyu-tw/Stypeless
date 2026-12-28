import { sql } from "@/lib/db";
import { json, requireRole, requireViewer } from "@/lib/session";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const denied = requireRole(viewer, ["admin", "auditor", "member"]);
  if (denied) return denied;

  const teamWide = viewer.role === "admin" || viewer.role === "auditor";
  const totals = await sql<{
    sessions: string;
    words: string;
    saved: string;
    fillers: string;
    pii: string;
  }>(
    teamWide
      ? `select count(*)::text as sessions,
            coalesce(sum(word_count),0)::text as words,
            coalesce(sum(time_saved_seconds),0)::text as saved,
            coalesce(sum(fillers_removed),0)::text as fillers,
            coalesce(sum(pii_redacted),0)::text as pii
     from dictation_history`
      : `select count(*)::text as sessions,
            coalesce(sum(word_count),0)::text as words,
            coalesce(sum(time_saved_seconds),0)::text as saved,
            coalesce(sum(fillers_removed),0)::text as fillers,
            coalesce(sum(pii_redacted),0)::text as pii
     from dictation_history where owner_sub = $1`,
    teamWide ? [] : [viewer.sub],
  );
  const langs = await sql<{ source_lang: string; count: string }>(
    teamWide
      ? `select source_lang, count(*)::text as count from dictation_history group by source_lang`
      : `select source_lang, count(*)::text as count from dictation_history where owner_sub = $1 group by source_lang`,
    teamWide ? [] : [viewer.sub],
  );
  const sessions = Number(totals[0]?.sessions ?? 0);
  const words = Number(totals[0]?.words ?? 0);
  const seats = teamWide ? Math.max(1, sessions > 0 ? 8 : 1) : 1;
  return json({
    scope: teamWide ? "team" : "personal",
    sessions,
    words,
    timeSavedSeconds: Number(totals[0]?.saved ?? 0),
    fillersRemoved: Number(totals[0]?.fillers ?? 0),
    piiRedacted: Number(totals[0]?.pii ?? 0),
    languageMix: langs,
    seats,
    typelessProMonthly: seats * 30,
    typelessUltraMonthly: seats * 200,
    stypelessMonthly: 0,
    savingsVsPro: seats * 30,
    savingsVsUltra: seats * 200,
  });
}
