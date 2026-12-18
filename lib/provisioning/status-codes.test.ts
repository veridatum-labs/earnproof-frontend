import {
  getHealthDescription,
  getHealthColorClass,
  containsSuspiciousContent,
} from "./status-codes";

describe("Provisioning Status Codes", () => {
  describe("getHealthDescription", () => {
    it("returns description for healthy", () => {
      expect(getHealthDescription("healthy")).toBe(
        "All systems operational"
      );
    });

    it("returns description for degraded", () => {
      expect(getHealthDescription("degraded")).toBe(
        "Some services experiencing issues"
      );
    });

    it("returns description for down", () => {
      expect(getHealthDescription("down")).toBe("Critical service failure");
    });
  });

  describe("getHealthColorClass", () => {
    it("returns green for healthy", () => {
      const color = getHealthColorClass("healthy");
      expect(color).toContain("green");
    });

    it("returns amber for degraded", () => {
      const color = getHealthColorClass("degraded");
      expect(color).toContain("amber");
    });

    it("returns red for down", () => {
      const color = getHealthColorClass("down");
      expect(color).toContain("red");
    });
  });

  describe("containsSuspiciousContent", () => {
    it("detects bearer tokens", () => {
      const data = {
        status: { health: "healthy" },
        token: "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
      };
      expect(containsSuspiciousContent(data)).toBe(true);
    });

    it("detects raw attributes", () => {
      const data = {
        status: { health: "healthy" },
        raw_attributes: { email: "user@example.com" },
      };
      expect(containsSuspiciousContent(data)).toBe(true);
    });

    it("detects provider config", () => {
      const data = {
        status: { health: "healthy" },
        provider_config: { apiKey: "secret" },
      };
      expect(containsSuspiciousContent(data)).toBe(true);
    });

    it("allows clean response", () => {
      const data = {
        status: {
          health: "healthy",
          sync_state: "idle",
          last_sync: new Date().toISOString(),
          outcomes: { created: 1, updated: 2, deleted: 0, unchanged: 100 },
          conflicts: [],
          quarantine: [],
        },
        fetched_at: new Date().toISOString(),
      };
      expect(containsSuspiciousContent(data)).toBe(false);
    });

    it("detects secret in nested object", () => {
      const data = {
        status: { health: "healthy" },
        config: { credentials: { secret: "my-secret-token-123456789" } },
      };
      expect(containsSuspiciousContent(data)).toBe(true);
    });
  });
});
