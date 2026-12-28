import { sql } from "./db";
import { json } from "./session";

const WINDOW_MS = 10 * 60 * 1000;

export async function enforceRateLimit(
  viewerSub: string,
  bucket: string,
  limit: number,
): Promise<Response | null> {
  const now = Date.now();
  const windowStart = new Date(now - (now % WINDOW_MS)).toISOString();
  const rows = await sql<{ count: number; window_start: string }>(
    `insert into rate_limits (viewer_sub, bucket, window_start, count)
     values ($1, $2, $3, 1)
     on conflict (viewer_sub, bucket) do update set
       count = case when rate_limits.window_start = excluded.window_start then rate_limits.count + 1 else 1 end,
       window_start = excluded.window_start
     returning count, window_start`,
    [viewerSub, bucket, windowStart],
  );
  const count = Number(rows[0]?.count ?? 1);
  if (count > limit) {
    return json({ error: "rate_limited" }, 429);
  }
  return null;
}
