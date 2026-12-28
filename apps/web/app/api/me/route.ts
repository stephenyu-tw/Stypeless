import { json, requireViewer } from "@/lib/session";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  return json({
    name: viewer.name,
    email: viewer.email,
    role: viewer.role,
    simulated: viewer.simulated,
  });
}
