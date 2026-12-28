import { describe, expect, it } from "vitest";
import { defaultRoleFor, type IdentityLike } from "../src/lib/roles";
import { assertAddressAllowed, assertSafeEndpoint } from "../src/lib/safe-url";

const person = (overrides: Partial<IdentityLike> = {}): IdentityLike => ({
  verified: true,
  sub: "user:1",
  email: "owner@example.com",
  name: "Owner",
  kind: "person",
  appVisibility: "private",
  ...overrides,
});

describe("default roles", () => {
  it("makes only the first private-app person an admin", () => {
    expect(defaultRoleFor(person(), false)).toBe("admin");
    expect(defaultRoleFor(person({ sub: "user:2" }), true)).toBe("member");
  });

  it("keeps team admins as admins and everyone else as members", () => {
    expect(defaultRoleFor(person({ appVisibility: "team", teamRole: "admin" }), true)).toBe("admin");
    expect(defaultRoleFor(person({ appVisibility: "team", teamRole: "member" }), false)).toBe("member");
    expect(defaultRoleFor(person({ kind: "key" }), false)).toBe("member");
  });
});

describe("resolved endpoint safety", () => {
  it("rejects private and metadata addresses after resolution", () => {
    expect(() => assertAddressAllowed("10.0.0.8", false)).toThrow();
    expect(() => assertAddressAllowed("169.254.169.254", true)).toThrow();
    expect(() => assertAddressAllowed("127.0.0.1", false)).toThrow();
    expect(() => assertSafeEndpoint("https://user:pass@example.com/v1", { allowLocal: false })).toThrow();
  });
});
