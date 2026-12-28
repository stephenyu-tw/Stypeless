export type AppRole = "admin" | "member" | "auditor";

export type IdentityLike = {
  verified: true;
  sub: string;
  email: string;
  name: string;
  kind: "person" | "key";
  simulated?: boolean;
  appVisibility?: string;
  teamRole?: string;
};

export function defaultRoleFor(identity: IdentityLike, adminExists: boolean): AppRole {
  if (identity.kind === "key") return "member";
  if (identity.teamRole === "admin") return "admin";
  if (identity.appVisibility === "private" && identity.kind === "person" && !adminExists) return "admin";
  return "member";
}
