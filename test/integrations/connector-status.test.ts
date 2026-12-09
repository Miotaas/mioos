import { describe, it, expect } from "vitest";
import { connectorStatus } from "../../lib/integrations/connector-catalog";
describe("connector readiness", () => {
  it("does not mistake legacy connected records for a verified provider", () => {
    expect(connectorStatus("connected", [])).toBe("configured");
    expect(connectorStatus("configured", [])).toBe("configured");
  });
  it("downgrades a verified record when required configuration is missing", () => {
    expect(connectorStatus("verified_read", ["TOKEN"])).toBe("not_connected");
  });
  it("distinguishes internal simulation from provider reads", () => {
    expect(connectorStatus("local_only", [])).toBe("local_only");
    expect(connectorStatus("verified_read", [])).toBe("verified_read");
  });
});
