import { json, requireViewer } from "@/lib/session";
import { getProviderHealth } from "@/lib/providers";
import { getWarmupSnapshot } from "@/lib/warmup";
import { listModelCatalog } from "@stypeless/core";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const ram = Number(new URL(request.url).searchParams.get("ramGb") ?? "16");
  const health = await getProviderHealth(Number.isFinite(ram) ? ram : 16);
  return json({ ...health, warmup: getWarmupSnapshot(), catalog: listModelCatalog() });
}
