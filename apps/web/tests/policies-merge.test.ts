import { describe, expect, it } from "vitest";
import { mergePolicies, type Policies } from "../src/lib/policy-merge";

const current: Policies = {
  zeroDataRetention: true,
  piiRedaction: true,
  localOnly: false,
  defaultKeigo: "polite",
  defaultProfile: "slack",
};

describe("policy partial updates", () => {
  it("keeps existing values when the request body is partial", () => {
    expect(mergePolicies(current, { localOnly: true })).toEqual({
      ...current,
      localOnly: true,
    });
    expect(mergePolicies(current, { zeroDataRetention: undefined, defaultProfile: undefined })).toEqual(current);
  });
});
