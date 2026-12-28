import { findPii, redactPii } from "@stypeless/core";
import { json, requireViewer } from "@/lib/session";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const body = (await request.json().catch(() => null)) as { text?: string } | null;
  const text = String(body?.text ?? "").slice(0, 8000);
  const result = redactPii(text);
  return json({ redacted: result.text, matches: findPii(text) });
}
