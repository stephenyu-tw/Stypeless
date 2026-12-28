export function canEditGlossaryRow(
  viewer: { sub: string; role: string },
  row: { owner_sub: string | null; scope: string },
): boolean {
  if (viewer.role === "admin") return true;
  return row.scope === "personal" && row.owner_sub === viewer.sub;
}
