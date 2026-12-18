import {
  getReasonDescription,
  isKnownReasonCode,
  getAllReasonCodes,
} from "./reason-codes";

describe("Reason Codes", () => {
  describe("getReasonDescription", () => {
    it("returns description for known code", () => {
      expect(getReasonDescription("invalid_address")).toBe("Invalid address");
      expect(getReasonDescription("rate_limited")).toBe("Too many attempts");
    });

    it("returns generic message for unknown code", () => {
      expect(getReasonDescription("unknown_code")).toBe(
        "Delivery status unavailable"
      );
    });

    it("handles all known codes", () => {
      const codes = getAllReasonCodes();
      codes.forEach((code) => {
        const desc = getReasonDescription(code);
        expect(desc).not.toBe("Delivery status unavailable");
      });
    });
  });

  describe("isKnownReasonCode", () => {
    it("returns true for known codes", () => {
      expect(isKnownReasonCode("invalid_address")).toBe(true);
      expect(isKnownReasonCode("rate_limited")).toBe(true);
    });

    it("returns false for unknown codes", () => {
      expect(isKnownReasonCode("unknown")).toBe(false);
      expect(isKnownReasonCode("random_string")).toBe(false);
    });
  });

  describe("getAllReasonCodes", () => {
    it("returns array of all reason codes", () => {
      const codes = getAllReasonCodes();
      expect(Array.isArray(codes)).toBe(true);
      expect(codes.length).toBeGreaterThan(0);
    });

    it("returns expected codes", () => {
      const codes = getAllReasonCodes();
      expect(codes).toContain("invalid_address");
      expect(codes).toContain("rate_limited");
    });
  });
});
