import { PROFILES } from "@voxforge/core";
import { json, requireViewer } from "@/lib/session";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  return json({ profiles: Object.values(PROFILES) });
}
