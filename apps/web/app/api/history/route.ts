import { sql } from "@/lib/db";
import { json, requireViewer } from "@/lib/session";
import { getPolicies } from "@/lib/store";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const policies = await getPolicies();
  if (policies.zeroDataRetention) return json({ zdr: true, items: [] });
  const items = await sql(
    `select id, source_lang, target_lang, profile, raw_text, polished_text, word_count, time_saved_seconds, created_at
     from dictation_history where owner_sub = $1 order by created_at desc limit 100`,
    [viewer.sub],
  );
  return json({ zdr: false, items });
}
