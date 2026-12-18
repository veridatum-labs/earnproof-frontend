import {
  canViewProvisioning,
  canResync,
  verifyResyncAuthorization,
} from "./authorization";

describe("Provisioning Authorization", () => {
  describe("canViewProvisioning", () => {
    it("allows authenticated users", () => {
      const auth = { isAdmin: false, userId: "user-123" };
      expect(canViewProvisioning(auth)).toBe(true);
    });

    it("denies users without userId", () => {
      const auth = { isAdmin: false, userId: "" };
      expect(canViewProvisioning(auth)).toBe(false);
    });

    it("allows admin users", () => {
      const auth = { isAdmin: true, userId: "admin-123" };
      expect(canViewProvisioning(auth)).toBe(true);
    });
  });

  describe("canResync", () => {
    it("allows admin users", () => {
      const auth = { isAdmin: true, userId: "admin-123" };
      expect(canResync(auth)).toBe(true);
    });

    it("denies non-admin users", () => {
      const auth = { isAdmin: false, userId: "user-123" };
      expect(canResync(auth)).toBe(false);
    });

    it("requires explicit admin flag", () => {
      const auth = { isAdmin: undefined as any, userId: "user-123" };
      expect(canResync(auth)).toBe(false);
    });
  });

  describe("verifyResyncAuthorization", () => {
    it("returns true for admin", async () => {
      const auth = { isAdmin: true, userId: "admin-123" };
      const result = await verifyResyncAuthorization(auth);
      expect(result).toBe(true);
    });

    it("returns false for non-admin", async () => {
      const auth = { isAdmin: false, userId: "user-123" };
      const result = await verifyResyncAuthorization(auth);
      expect(result).toBe(false);
    });
  });
});
