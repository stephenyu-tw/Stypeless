import { describe, expect, it } from "vitest";
import { assertSafeEndpoint } from "../src/lib/safe-url";

describe("endpoint safety", () => {
  it("allows https cloud endpoints and local endpoints when enabled", () => {
    expect(assertSafeEndpoint("https://api.openai.com/v1", { allowLocal: false }).hostname).toBe("api.openai.com");
    expect(assertSafeEndpoint("http://127.0.0.1:8000/v1", { allowLocal: true }).port).toBe("8000");
  });

  it("blocks metadata hosts and local URLs when local routing is off", () => {
    expect(() => assertSafeEndpoint("http://169.254.169.254/latest", { allowLocal: true })).toThrow();
    expect(() => assertSafeEndpoint("http://127.0.0.1:11434/v1", { allowLocal: false })).toThrow();
  });
});
