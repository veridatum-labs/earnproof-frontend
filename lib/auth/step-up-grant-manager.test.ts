import { getStepUpGrantManager } from "./step-up-grant-manager";
import type { GrantV1 } from "./step-up-challenge";

describe("StepUpGrantManager", () => {
  const manager = getStepUpGrantManager();

  const validGrant: GrantV1 = {
    id: "550e8400-e29b-41d4-a716-446655440001",
    challengeId: "550e8400-e29b-41d4-a716-446655440000",
    action: "revoke-sessions",
    scope: "account:admin",
    grantedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    idempotencyKey: "req-123",
  };

  beforeEach(() => {
    manager.clear();
  });

  describe("store and get", () => {
    it("stores and retrieves a grant", () => {
      manager.store(validGrant);
      const retrieved = manager.get(validGrant.id);
      expect(retrieved).toEqual(validGrant);
    });

    it("returns null for non-existent grant", () => {
      const retrieved = manager.get("non-existent-id");
      expect(retrieved).toBeNull();
    });

    it("removes expired grants on retrieval", () => {
      const expiredGrant: GrantV1 = {
        ...validGrant,
        id: "expired-id",
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      };

      manager.store(expiredGrant);
      const retrieved = manager.get("expired-id");
      expect(retrieved).toBeNull();
    });
  });

  describe("verify", () => {
    it("verifies correct grant with matching action and scope", () => {
      manager.store(validGrant);
      const isValid = manager.verify(
        validGrant.id,
        "revoke-sessions",
        "account:admin"
      );
      expect(isValid).toBe(true);
    });

    it("rejects grant with mismatched action", () => {
      manager.store(validGrant);
      const isValid = manager.verify(
        validGrant.id,
        "different-action",
        "account:admin"
      );
      expect(isValid).toBe(false);
    });

    it("rejects grant with mismatched scope", () => {
      manager.store(validGrant);
      const isValid = manager.verify(
        validGrant.id,
        "revoke-sessions",
        "different-scope"
      );
      expect(isValid).toBe(false);
    });

    it("rejects non-existent grant", () => {
      const isValid = manager.verify(
        "non-existent",
        "revoke-sessions",
        "account:admin"
      );
      expect(isValid).toBe(false);
    });

    it("rejects expired grant", () => {
      const expiredGrant: GrantV1 = {
        ...validGrant,
        id: "expired-id",
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      };

      manager.store(expiredGrant);
      const isValid = manager.verify(
        "expired-id",
        "revoke-sessions",
        "account:admin"
      );
      expect(isValid).toBe(false);
    });
  });

  describe("revoke", () => {
    it("revokes a grant", () => {
      manager.store(validGrant);
      manager.revoke(validGrant.id);
      const retrieved = manager.get(validGrant.id);
      expect(retrieved).toBeNull();
    });

    it("does not error when revoking non-existent grant", () => {
      expect(() => manager.revoke("non-existent")).not.toThrow();
    });
  });

  describe("cleanup", () => {
    it("removes all expired grants", () => {
      const expiredGrant: GrantV1 = {
        ...validGrant,
        id: "expired-id",
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      };

      manager.store(validGrant);
      manager.store(expiredGrant);

      manager.cleanup();

      expect(manager.get(validGrant.id)).not.toBeNull();
      expect(manager.get("expired-id")).toBeNull();
    });
  });

  describe("concurrent operations", () => {
    it("handles concurrent stores", async () => {
      const grants = Array.from({ length: 5 }, (_, i) => ({
        ...validGrant,
        id: `grant-${i}`,
      }));

      await Promise.all(grants.map((g) => Promise.resolve(manager.store(g))));

      grants.forEach((g) => {
        expect(manager.get(g.id)).toEqual(g);
      });
    });

    it("handles concurrent verify operations", async () => {
      manager.store(validGrant);

      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          Promise.resolve(
            manager.verify(validGrant.id, "revoke-sessions", "account:admin")
          )
        )
      );

      expect(results.every((r) => r === true)).toBe(true);
    });
  });

  describe("clear", () => {
    it("removes all grants", () => {
      manager.store(validGrant);
      manager.clear();
      expect(manager.get(validGrant.id)).toBeNull();
    });
  });
});
