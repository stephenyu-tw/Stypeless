import { json, requireViewer } from "@/lib/session";
import { getWarmupSnapshot, warmupLocalModels } from "@/lib/warmup";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  return json(getWarmupSnapshot());
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const body = (await request.json().catch(() => ({}))) as { force?: boolean };
  const snapshot = await warmupLocalModels(Boolean(body.force));
  return json(snapshot);
}
