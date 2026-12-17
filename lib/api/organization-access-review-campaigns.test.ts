/**
 * Tests for organization access review campaign functionality
 *
 * Covers positive, negative, boundary, authorization, and regression scenarios
 */

import {
  validateCampaignDateRange,
  validateReviewTypes,
  validateAssignees,
  formatCampaignStatus,
  formatReviewDecision,
  formatAccessReviewType,
  getCampaignStatusTone,
} from "./organization-access-review-campaigns";

describe("Organization Access Review Campaigns", () => {
  describe("validateCampaignDateRange", () => {
    describe("positive cases", () => {
      it("accepts valid future date range", () => {
        const start = new Date(Date.now() + 86400000).toISOString(); // +1 day
        const end = new Date(Date.now() + 172800000).toISOString(); // +2 days
        expect(validateCampaignDateRange(start, end)).toBeNull();
      });

      it("accepts 1-day campaign duration", () => {
        const start = new Date(Date.now() + 86400000).toISOString();
        const end = new Date(Date.now() + 172800000).toISOString();
        expect(validateCampaignDateRange(start, end)).toBeNull();
      });

      it("accepts 90-day campaign duration", () => {
        const start = new Date(Date.now() + 86400000).toISOString();
        const end = new Date(Date.now() + 86400000 * 91).toISOString(); // +91 days
        expect(validateCampaignDateRange(start, end)).toBeNull();
      });

      it("accepts campaigns starting in the distant future", () => {
        const start = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(); // +1 year
        const end = new Date(Date.now() + 366 * 24 * 60 * 60 * 1000).toISOString();
        expect(validateCampaignDateRange(start, end)).toBeNull();
      });
    });

    describe("negative cases", () => {
      it("rejects invalid start date", () => {
        const result = validateCampaignDateRange("not-a-date", "2025-12-31T23:59:59Z");
        expect(result).toContain("invalid");
      });

      it("rejects invalid end date", () => {
        const result = validateCampaignDateRange("2025-01-01T00:00:00Z", "not-a-date");
        expect(result).toContain("invalid");
      });

      it("rejects start date equal to end date", () => {
        const date = new Date(Date.now() + 86400000).toISOString();
        const result = validateCampaignDateRange(date, date);
        expect(result).toContain("before");
      });

      it("rejects start date after end date", () => {
        const start = new Date(Date.now() + 172800000).toISOString();
        const end = new Date(Date.now() + 86400000).toISOString();
        const result = validateCampaignDateRange(start, end);
        expect(result).toContain("before");
      });

      it("rejects past end date", () => {
        const start = new Date(Date.now() - 86400000).toISOString();
        const end = new Date(Date.now() + 86400000).toISOString();
        const result = validateCampaignDateRange(start, end);
        expect(result).not.toBeNull();
      });

      it("rejects past start date", () => {
        const start = new Date(Date.now() - 86400000).toISOString();
        const end = new Date(Date.now() + 86400000).toISOString();
        const result = validateCampaignDateRange(start, end);
        expect(result).not.toBeNull();
      });
    });

    describe("boundary cases", () => {
      it("rejects duration less than 1 day", () => {
        const start = new Date(Date.now() + 86400000).toISOString();
        const end = new Date(Date.now() + 86400000 + 3600000).toISOString(); // +1 hour
        const result = validateCampaignDateRange(start, end);
        expect(result).toContain("at least 1 day");
      });

      it("rejects duration greater than 90 days", () => {
        const start = new Date(Date.now() + 86400000).toISOString();
        const end = new Date(Date.now() + 86400000 * 91 + 1000).toISOString(); // 91 days + 1 second
        const result = validateCampaignDateRange(start, end);
        expect(result).toContain("exceed 90 days");
      });
    });
  });

  describe("validateReviewTypes", () => {
    describe("positive cases", () => {
      it("accepts single review type", () => {
        expect(validateReviewTypes(["MEMBER_ACCESS"])).toBeNull();
      });

      it("accepts multiple review types", () => {
        expect(validateReviewTypes(["MEMBER_ACCESS", "API_KEYS", "SUPPORT_ACCESS"])).toBeNull();
      });

      it("accepts API_KEYS type", () => {
        expect(validateReviewTypes(["API_KEYS"])).toBeNull();
      });

      it("accepts SUPPORT_ACCESS type", () => {
        expect(validateReviewTypes(["SUPPORT_ACCESS"])).toBeNull();
      });
    });

    describe("negative cases", () => {
      it("rejects empty array", () => {
        const result = validateReviewTypes([]);
        expect(result).toContain("at least one");
      });

      it("rejects invalid review type", () => {
        const result = validateReviewTypes(["INVALID_TYPE"] as any);
        expect(result).toContain("Invalid");
      });

      it("rejects mixed valid and invalid types", () => {
        const result = validateReviewTypes(["MEMBER_ACCESS", "INVALID"] as any);
        expect(result).toContain("Invalid");
      });
    });

    describe("boundary cases", () => {
      it("rejects array with more types than available", () => {
        const result = validateReviewTypes([
          "MEMBER_ACCESS",
          "API_KEYS",
          "SUPPORT_ACCESS",
          "EXTRA" as any,
        ]);
        expect(result).toContain("Invalid");
      });
    });
  });

  describe("validateAssignees", () => {
    const validAddress = "GBRPYHIL2CI3WHZDTOOQFC6EB4KJJGUJJBBZRX7OC5YLVTLV2G6TP7P";

    describe("positive cases", () => {
      it("accepts single valid wallet address", () => {
        expect(validateAssignees([validAddress])).toBeNull();
      });

      it("accepts multiple valid wallet addresses", () => {
        expect(
          validateAssignees([
            validAddress,
            "GBZVMCVX7RPMQNUL3VKHQP6JQHMJ3H23LMWFZIVBCM2J2QGYJ5VZZTZ",
          ])
        ).toBeNull();
      });

      it("accepts whitespace-padded addresses", () => {
        expect(validateAssignees(["  " + validAddress + "  "])).toBeNull();
      });

      it("accepts 50 addresses (boundary)", () => {
        const addresses = Array.from({ length: 50 }, (_, i) =>
          validAddress.replace("P", String.fromCharCode(65 + (i % 26)))
        );
        expect(validateAssignees(addresses)).toBeNull();
      });
    });

    describe("negative cases", () => {
      it("rejects empty array", () => {
        const result = validateAssignees([]);
        expect(result).toContain("at least one");
      });

      it("rejects invalid wallet address format", () => {
        const result = validateAssignees(["INVALID_ADDRESS"]);
        expect(result).toContain("Invalid");
      });

      it("rejects address too short", () => {
        const result = validateAssignees(["GBRPYHIL2CI3WHZDTOOQFC6EB4KJJGUJJBBZRX"]);
        expect(result).toContain("Invalid");
      });

      it("rejects address too long", () => {
        const result = validateAssignees(["G" + "BRPYHIL2CI3WHZDTOOQFC6EB4KJJGUJJBBZRX7OC5YLVTLV2G6TP7PP"]);
        expect(result).toContain("Invalid");
      });

      it("rejects address not starting with G", () => {
        const result = validateAssignees(["ABRPYHIL2CI3WHZDTOOQFC6EB4KJJGUJJBBZRX7OC5YLVTLV2G6TP7P"]);
        expect(result).toContain("Invalid");
      });

      it("rejects address with invalid characters", () => {
        const result = validateAssignees(["GBRPYHIL2CI3WHZDTOOQFC6EB4KJJGUJJBBZRX7OC5YLVTLV2G6TP7!"]);
        expect(result).toContain("Invalid");
      });

      it("rejects duplicate addresses", () => {
        const result = validateAssignees([validAddress, validAddress]);
        expect(result).toContain("Duplicate");
      });

      it("rejects duplicate addresses after trimming", () => {
        const result = validateAssignees([validAddress, "  " + validAddress + "  "]);
        expect(result).toContain("Duplicate");
      });
    });

    describe("boundary cases", () => {
      it("rejects 51 addresses (exceeds limit)", () => {
        const addresses = Array.from({ length: 51 }, (_, i) =>
          validAddress.replace("P", String.fromCharCode(65 + (i % 26)))
        );
        const result = validateAssignees(addresses);
        expect(result).toContain("more than 50");
      });
    });
  });

  describe("Formatting utilities", () => {
    describe("formatCampaignStatus", () => {
      it("formats PENDING", () => {
        expect(formatCampaignStatus("PENDING")).toBe("Pending");
      });

      it("formats ACTIVE", () => {
        expect(formatCampaignStatus("ACTIVE")).toBe("Active");
      });

      it("formats COMPLETED", () => {
        expect(formatCampaignStatus("COMPLETED")).toBe("Completed");
      });

      it("formats PAUSED", () => {
        expect(formatCampaignStatus("PAUSED")).toBe("Paused");
      });

      it("formats CANCELLED", () => {
        expect(formatCampaignStatus("CANCELLED")).toBe("Cancelled");
      });
    });

    describe("getCampaignStatusTone", () => {
      it("returns accent for ACTIVE", () => {
        expect(getCampaignStatusTone("ACTIVE")).toBe("accent");
      });

      it("returns success for COMPLETED", () => {
        expect(getCampaignStatusTone("COMPLETED")).toBe("success");
      });

      it("returns warning for PENDING", () => {
        expect(getCampaignStatusTone("PENDING")).toBe("warning");
      });
    });

    describe("formatReviewDecision", () => {
      it("formats PENDING", () => {
        expect(formatReviewDecision("PENDING")).toBe("Pending Review");
      });

      it("formats APPROVED", () => {
        expect(formatReviewDecision("APPROVED")).toBe("Approved");
      });

      it("formats REJECTED", () => {
        expect(formatReviewDecision("REJECTED")).toBe("Rejected");
      });

      it("formats ABSTAINED", () => {
        expect(formatReviewDecision("ABSTAINED")).toBe("Abstained");
      });
    });

    describe("formatAccessReviewType", () => {
      it("formats MEMBER_ACCESS", () => {
        expect(formatAccessReviewType("MEMBER_ACCESS")).toBe("Member Roles");
      });

      it("formats API_KEYS", () => {
        expect(formatAccessReviewType("API_KEYS")).toBe("API Keys");
      });

      it("formats SUPPORT_ACCESS", () => {
        expect(formatAccessReviewType("SUPPORT_ACCESS")).toBe("Support Access");
      });
    });
  });
});
