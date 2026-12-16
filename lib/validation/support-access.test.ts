/**
 * Validation tests for support access consent schemas.
 */

import {
  supportAccessConsentSchema,
  supportAccessDecisionSchema,
  scopeListSchema,
  reasonCodeSchema,
  createSupportAccessConsentRequestSchema,
  isConsentActive,
  isConsentExpired,
  isConsentRevokable,
  isConsentPending,
  formatTimeRemaining,
} from "@/lib/validation/support-access";
import {
  FIXTURE_ACTIVE_CONSENT,
  FIXTURE_PENDING_CONSENT,
  FIXTURE_EXPIRED_CONSENT,
  FIXTURE_REVOKED_CONSENT,
  TEST_TIMESTAMPS,
} from "@/data/fixtures/support-access-fixtures";

describe("Support Access Validation", () => {
  describe("scopeListSchema", () => {
    it("accepts valid scope array", () => {
      const result = scopeListSchema.safeParse(["activity-log", "session-info"]);
      expect(result.success).toBe(true);
    });

    it("rejects empty scope array", () => {
      const result = scopeListSchema.safeParse([]);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toContain("At least one scope");
    });

    it("rejects duplicate scopes", () => {
      const result = scopeListSchema.safeParse(["activity-log", "activity-log"]);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toContain("Duplicate");
    });

    it("rejects invalid scope", () => {
      const result = scopeListSchema.safeParse(["invalid-scope" as any]);
      expect(result.success).toBe(false);
    });
  });

  describe("reasonCodeSchema", () => {
    it("accepts valid reason codes", () => {
      const codes = [
        "troubleshoot-auth",
        "investigate-issue",
        "verify-operation",
        "audit-verification",
        "incident-response",
      ];

      codes.forEach((code) => {
        const result = reasonCodeSchema.safeParse(code);
        expect(result.success).toBe(true);
      });
    });

    it("rejects invalid reason code", () => {
      const result = reasonCodeSchema.safeParse("invalid-reason");
      expect(result.success).toBe(false);
    });
  });

  describe("supportAccessConsentSchema", () => {
    it("accepts valid consent", () => {
      const result = supportAccessConsentSchema.safeParse(FIXTURE_ACTIVE_CONSENT);
      expect(result.success).toBe(true);
    });

    it("validates start < expiry", () => {
      const invalid = {
        ...FIXTURE_ACTIVE_CONSENT,
        startAt: TEST_TIMESTAMPS.nextWeek,
        expiresAt: TEST_TIMESTAMPS.now,
      };

      const result = supportAccessConsentSchema.safeParse(invalid);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toContain("Start time must be before");
    });

    it("validates maximum duration of 7 days", () => {
      const invalid = {
        ...FIXTURE_ACTIVE_CONSENT,
        startAt: TEST_TIMESTAMPS.now,
        expiresAt: new Date(new Date(TEST_TIMESTAMPS.now).getTime() + 8 * 24 * 60 * 60 * 1000)
          .toISOString(),
      };

      const result = supportAccessConsentSchema.safeParse(invalid);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toContain("cannot exceed 7 days");
    });

    it("requires strict fields (no extra properties)", () => {
      const invalid = {
        ...FIXTURE_ACTIVE_CONSENT,
        extraField: "should not be here",
      };

      const result = supportAccessConsentSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });
  });

  describe("supportAccessDecisionSchema", () => {
    it("accepts approval decision", () => {
      const decision = {
        consentId: FIXTURE_PENDING_CONSENT.id,
        decision: "approve" as const,
        approvedBy: "user_admin_123",
        approvedAt: TEST_TIMESTAMPS.now,
      };

      const result = supportAccessDecisionSchema.safeParse(decision);
      expect(result.success).toBe(true);
    });

    it("requires reason for rejection", () => {
      const decision = {
        consentId: FIXTURE_PENDING_CONSENT.id,
        decision: "reject" as const,
        approvedBy: "user_admin_123",
        approvedAt: TEST_TIMESTAMPS.now,
      };

      const result = supportAccessDecisionSchema.safeParse(decision);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toContain("Rejection reason is required");
    });

    it("accepts rejection with reason", () => {
      const decision = {
        consentId: FIXTURE_PENDING_CONSENT.id,
        decision: "reject" as const,
        approvedBy: "user_admin_123",
        approvedAt: TEST_TIMESTAMPS.now,
        reason: "Unnecessary access request",
      };

      const result = supportAccessDecisionSchema.safeParse(decision);
      expect(result.success).toBe(true);
    });
  });

  describe("createSupportAccessConsentRequestSchema", () => {
    it("accepts valid request", () => {
      const request = {
        scopes: ["activity-log"],
        reasonCode: "troubleshoot-auth" as const,
        reasonDescription: "User auth issues",
        durationMinutes: 60,
        operatorId: "op_support_123",
      };

      const result = createSupportAccessConsentRequestSchema.safeParse(request);
      expect(result.success).toBe(true);
    });

    it("rejects invalid duration (too short)", () => {
      const request = {
        scopes: ["activity-log"],
        reasonCode: "troubleshoot-auth" as const,
        durationMinutes: 0,
        operatorId: "op_support_123",
      };

      const result = createSupportAccessConsentRequestSchema.safeParse(request);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toContain("at least 1 minute");
    });

    it("rejects invalid duration (too long)", () => {
      const request = {
        scopes: ["activity-log"],
        reasonCode: "troubleshoot-auth" as const,
        durationMinutes: 8 * 24 * 60, // 8 days
        operatorId: "op_support_123",
      };

      const result = createSupportAccessConsentRequestSchema.safeParse(request);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toContain("cannot exceed 7 days");
    });
  });

  describe("Helper functions", () => {
    describe("isConsentActive", () => {
      it("returns true for active consent", () => {
        expect(isConsentActive(FIXTURE_ACTIVE_CONSENT)).toBe(true);
      });

      it("returns false for pending consent", () => {
        expect(isConsentActive(FIXTURE_PENDING_CONSENT)).toBe(false);
      });

      it("returns false for expired consent", () => {
        expect(isConsentActive(FIXTURE_EXPIRED_CONSENT)).toBe(false);
      });

      it("returns false for revoked consent", () => {
        expect(isConsentActive(FIXTURE_REVOKED_CONSENT)).toBe(false);
      });
    });

    describe("isConsentExpired", () => {
      it("returns false for active consent", () => {
        expect(isConsentExpired(FIXTURE_ACTIVE_CONSENT)).toBe(false);
      });

      it("returns true for expired consent", () => {
        expect(isConsentExpired(FIXTURE_EXPIRED_CONSENT)).toBe(true);
      });
    });

    describe("isConsentRevokable", () => {
      it("returns true for active consent", () => {
        expect(isConsentRevokable(FIXTURE_ACTIVE_CONSENT)).toBe(true);
      });

      it("returns true for pending consent", () => {
        expect(isConsentRevokable(FIXTURE_PENDING_CONSENT)).toBe(true);
      });

      it("returns false for expired consent", () => {
        expect(isConsentRevokable(FIXTURE_EXPIRED_CONSENT)).toBe(false);
      });

      it("returns false for revoked consent", () => {
        expect(isConsentRevokable(FIXTURE_REVOKED_CONSENT)).toBe(false);
      });
    });

    describe("isConsentPending", () => {
      it("returns true for pending consent", () => {
        expect(isConsentPending(FIXTURE_PENDING_CONSENT)).toBe(true);
      });

      it("returns false for active consent", () => {
        expect(isConsentPending(FIXTURE_ACTIVE_CONSENT)).toBe(false);
      });
    });

    describe("formatTimeRemaining", () => {
      it("formats future time correctly", () => {
        const result = formatTimeRemaining(TEST_TIMESTAMPS.nextWeek);
        expect(result).toMatch(/day|hour|minute/);
        expect(result).not.toBe("Expired");
      });

      it("returns 'Expired' for past time", () => {
        const result = formatTimeRemaining(TEST_TIMESTAMPS.yesterday);
        expect(result).toBe("Expired");
      });
    });
  });

  describe("Boundary Cases", () => {
    it("validates minimum 1-minute duration", () => {
      const request = {
        scopes: ["activity-log"],
        reasonCode: "troubleshoot-auth" as const,
        durationMinutes: 1,
        operatorId: "op_support_123",
      };

      const result = createSupportAccessConsentRequestSchema.safeParse(request);
      expect(result.success).toBe(true);
    });

    it("validates maximum 7-day duration", () => {
      const request = {
        scopes: ["activity-log"],
        reasonCode: "troubleshoot-auth" as const,
        durationMinutes: 7 * 24 * 60, // Exactly 7 days
        operatorId: "op_support_123",
      };

      const result = createSupportAccessConsentRequestSchema.safeParse(request);
      expect(result.success).toBe(true);
    });

    it("validates scope description length", () => {
      const request = {
        scopes: ["activity-log"],
        reasonCode: "troubleshoot-auth" as const,
        reasonDescription: "a".repeat(1001), // Too long
        durationMinutes: 60,
        operatorId: "op_support_123",
      };

      const result = createSupportAccessConsentRequestSchema.safeParse(request);
      expect(result.success).toBe(false);
    });
  });

  describe("Authorization Checks", () => {
    it("validates operator ID format", () => {
      const consent = {
        ...FIXTURE_ACTIVE_CONSENT,
        operator: {
          ...FIXTURE_ACTIVE_CONSENT.operator,
          operatorId: "", // Empty operator ID
        },
      };

      const result = supportAccessConsentSchema.safeParse(consent);
      expect(result.success).toBe(false);
    });

    it("validates scope is non-empty", () => {
      const consent = {
        ...FIXTURE_ACTIVE_CONSENT,
        scopes: [], // Empty scopes
      };

      const result = supportAccessConsentSchema.safeParse(consent);
      expect(result.success).toBe(false);
    });
  });
});
