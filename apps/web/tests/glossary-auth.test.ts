import { describe, expect, it } from "vitest";
import { canEditGlossaryRow } from "../src/lib/glossary-auth";

describe("glossary ownership", () => {
  it("lets members edit only their own personal terms", () => {
    expect(canEditGlossaryRow({ sub: "user:2", role: "member" }, { owner_sub: "user:2", scope: "personal" })).toBe(true);
    expect(canEditGlossaryRow({ sub: "user:2", role: "member" }, { owner_sub: "user:1", scope: "personal" })).toBe(false);
    expect(canEditGlossaryRow({ sub: "user:2", role: "member" }, { owner_sub: null, scope: "organization" })).toBe(false);
  });

  it("lets admins edit organization terms", () => {
    expect(canEditGlossaryRow({ sub: "user:1", role: "admin" }, { owner_sub: null, scope: "organization" })).toBe(true);
  });
});
