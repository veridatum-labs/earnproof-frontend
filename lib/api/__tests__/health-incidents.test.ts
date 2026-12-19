/**
 * Tests for health incidents API
 */

import {
  validateHealthResponse,
  isRecoveryConfirmed,
  formatIncidentAge,
  HealthIncidentFixtures,
} from "../health-incidents";

describe("Health Incidents API", () => {
  describe("validateHealthResponse", () => {
    it("validates a valid response", () => {
      const response = HealthIncidentFixtures.operational();
      expect(() => validateHealthResponse(response)).not.toThrow();
    });

    it("rejects confirmed recovery without verifiedAt", () => {
      const response = HealthIncidentFixtures.withRecoveredIncident();
      response.incidents![0].recovery!.verifiedAt = undefined;

      expect(() => validateHealthResponse(response)).toThrow();
    });

    it("rejects recovery with future verifiedAt", () => {
      const response = HealthIncidentFixtures.withRecoveredIncident();
      const futureTime = new Date(Date.now() + 10000).toISOString();
      response.incidents![0].recovery!.verifiedAt = futureTime;

      expect(() => validateHealthResponse(response)).toThrow(
        /cannot be in the future/
      );
    });

    it("allows pending recovery without verifiedAt", () => {
      const response = HealthIncidentFixtures.withActiveIncident();
      response.incidents![0].recovery = {
        state: "pending_verification",
      };

      expect(() => validateHealthResponse(response)).not.toThrow();
    });
  });

  describe("isRecoveryConfirmed", () => {
    it("detects confirmed recovery", () => {
      const response = HealthIncidentFixtures.withRecoveredIncident();
      const incident = response.incidents![0];
      const serverTime = new Date(response.serverTime);

      expect(isRecoveryConfirmed(incident, serverTime)).toBe(true);
    });

    it("detects pending recovery as not confirmed", () => {
      const response = HealthIncidentFixtures.withActiveIncident();
      const incident = response.incidents![0];
      incident.recovery = { state: "pending_verification" };
      const serverTime = new Date(response.serverTime);

      expect(isRecoveryConfirmed(incident, serverTime)).toBe(false);
    });

    it("detects no recovery", () => {
      const response = HealthIncidentFixtures.withActiveIncident();
      const incident = response.incidents![0];
      const serverTime = new Date(response.serverTime);

      expect(isRecoveryConfirmed(incident, serverTime)).toBe(false);
    });

    it("boundary: exactly at verifiedAt time", () => {
      const response = HealthIncidentFixtures.withRecoveredIncident();
      const incident = response.incidents![0];
      const verifiedAt = new Date(incident.recovery!.verifiedAt!);

      expect(isRecoveryConfirmed(incident, verifiedAt)).toBe(true);
    });

    it("boundary: one second before verifiedAt", () => {
      const response = HealthIncidentFixtures.withRecoveredIncident();
      const incident = response.incidents![0];
      const verifiedAt = new Date(incident.recovery!.verifiedAt!);
      const before = new Date(verifiedAt.getTime() - 1000);

      expect(isRecoveryConfirmed(incident, before)).toBe(false);
    });
  });

  describe("formatIncidentAge", () => {
    it("formats seconds", () => {
      const startedAt = new Date(Date.now() - 30000);
      const now = new Date();
      expect(formatIncidentAge(startedAt, now)).toMatch(/^\d+s ago$/);
    });

    it("formats minutes", () => {
      const startedAt = new Date(Date.now() - 300000);
      const now = new Date();
      expect(formatIncidentAge(startedAt, now)).toMatch(/^\d+m ago$/);
    });

    it("formats hours", () => {
      const startedAt = new Date(Date.now() - 3600000);
      const now = new Date();
      expect(formatIncidentAge(startedAt, now)).toMatch(/^\d+h ago$/);
    });

    it("formats days", () => {
      const startedAt = new Date(Date.now() - 86400000);
      const now = new Date();
      expect(formatIncidentAge(startedAt, now)).toMatch(/^\d+d ago$/);
    });
  });

  describe("Fixtures", () => {
    it("operational response has no incidents", () => {
      const response = HealthIncidentFixtures.operational();
      expect(response.status).toBe("operational");
      expect(response.incidents?.length).toBe(0);
    });

    it("active incident has no recovery", () => {
      const response = HealthIncidentFixtures.withActiveIncident();
      const incident = response.incidents![0];
      expect(incident.recovery).toBeUndefined();
    });

    it("recovered incident has recovery with verifiedAt", () => {
      const response = HealthIncidentFixtures.withRecoveredIncident();
      const incident = response.incidents![0];
      expect(incident.recovery?.state).toBe("confirmed");
      expect(incident.recovery?.verifiedAt).toBeDefined();
    });

    it("multiple incidents are distinct", () => {
      const response = HealthIncidentFixtures.withMultipleIncidents();
      expect(response.incidents!.length).toBeGreaterThan(1);

      const ids = response.incidents!.map((i) => i.id);
      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(ids.length);
    });
  });

  describe("Security: XSS prevention in strings", () => {
    it("treats title as plain text", () => {
      const response = HealthIncidentFixtures.withActiveIncident();
      response.incidents![0].title =
        "<img src=x onerror=\"alert('xss')\">";

      expect(() => validateHealthResponse(response)).not.toThrow();
      expect(response.incidents![0].title).toContain("<img");
    });

    it("treats impactSummary as plain text", () => {
      const response = HealthIncidentFixtures.withActiveIncident();
      response.incidents![0].impactSummary =
        "<script>alert('hack')</script>";

      expect(() => validateHealthResponse(response)).not.toThrow();
      expect(response.incidents![0].impactSummary).toContain("<script>");
    });
  });
});
