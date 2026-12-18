import {
  validateGrantMatch,
  isGrantValid,
  ChallengeV1Schema,
  GrantV1Schema,
} from "./step-up-challenge";
import type { GrantV1, ChallengeV1 } from "./step-up-challenge";

describe("Step-Up Challenge", () => {
  const validChallenge: ChallengeV1 = {
    id: "550e8400-e29b-41d4-a716-446655440000",
    action: "revoke-sessions",
    method: "password",
    scope: "account:admin",
    expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    createdAt: new Date().toISOString(),
  };

  const validGrant: GrantV1 = {
    id: "550e8400-e29b-41d4-a716-446655440001",
    challengeId: validChallenge.id,
    action: "revoke-sessions",
    scope: "account:admin",
    grantedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 1000 * 60 * 1000).toISOString(),
    idempotencyKey: "req-123",
  };

  describe("ChallengeV1Schema", () => {
    it("validates correct challenge", () => {
      const result = ChallengeV1Schema.safeParse(validChallenge);
      expect(result.success).toBe(true);
    });

    it("rejects missing fields", () => {
      const result = ChallengeV1Schema.safeParse({ id: "test" });
      expect(result.success).toBe(false);
    });

    it("rejects invalid method", () => {
      const result = ChallengeV1Schema.safeParse({
        ...validChallenge,
        method: "invalid",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("GrantV1Schema", () => {
    it("validates correct grant", () => {
      const result = GrantV1Schema.safeParse(validGrant);
      expect(result.success).toBe(true);
    });

    it("rejects missing fields", () => {
      const result = GrantV1Schema.safeParse({ id: "test" });
      expect(result.success).toBe(false);
    });
  });

  describe("validateGrantMatch", () => {
    it("matches correct action and scope", () => {
      const isMatch = validateGrantMatch(
        validGrant,
        "revoke-sessions",
        "account:admin"
      );
      expect(isMatch).toBe(true);
    });

    it("rejects mismatched action", () => {
      const isMatch = validateGrantMatch(
        validGrant,
        "different-action",
        "account:admin"
      );
      expect(isMatch).toBe(false);
    });

    it("rejects mismatched scope", () => {
      const isMatch = validateGrantMatch(
        validGrant,
        "revoke-sessions",
        "different-scope"
      );
      expect(isMatch).toBe(false);
    });

    it("rejects both mismatched", () => {
      const isMatch = validateGrantMatch(
        validGrant,
        "wrong-action",
        "wrong-scope"
      );
      expect(isMatch).toBe(false);
    });
  });

  describe("isGrantValid", () => {
    it("returns true for valid grant", () => {
      const grant = {
        ...validGrant,
        expiresAt: new Date(Date.now() + 1000).toISOString(),
      };
      expect(isGrantValid(grant)).toBe(true);
    });

    it("returns false for expired grant", () => {
      const grant = {
        ...validGrant,
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      };
      expect(isGrantValid(grant)).toBe(false);
    });

    it("returns false at exact expiry boundary", () => {
      const now = new Date();
      const grant = {
        ...validGrant,
        expiresAt: now.toISOString(),
      };
      expect(isGrantValid(grant)).toBe(false);
    });
  });

  describe("concurrent validation", () => {
    it("handles concurrent grant validations", async () => {
      const promises = Array.from({ length: 5 }, () =>
        Promise.resolve(isGrantValid(validGrant))
      );

      const results = await Promise.all(promises);
      expect(results).toHaveLength(5);
      expect(results.every((r) => typeof r === "boolean")).toBe(true);
    });
  });
});
