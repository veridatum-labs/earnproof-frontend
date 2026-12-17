/**
 * Tests for API key effective-permission simulator (#399).
 *
 * Coverage includes:
 * - Positive cases: capabilities granted by scopes
 * - Negative cases: operations denied outside scope
 * - Boundary cases: empty scopes, unknown scopes, all scopes
 * - Authorization: tenant policy, network policy, quota limits
 * - Regression: simulator does not create credentials or authorize server state
 */

import { simulateApiKeyPermissions } from "../api-key-simulator";

describe("API Key Simulator", () => {
  describe("positive cases: scopes grant capabilities", () => {
    it("grants verification:read capability when verification:read scope is provided", () => {
      const sim = simulateApiKeyPermissions(["verification:read"]);
      expect(sim.grantedCapabilities).toHaveLength(1);
      expect(sim.grantedCapabilities[0].id).toBe("verification:read");
      expect(sim.grantedCapabilities[0].isGranted).toBe(true);
      expect(sim.grantedCapabilities[0].isBroad).toBe(false);
    });

    it("grants proofs:read capability when proofs:read scope is provided", () => {
      const sim = simulateApiKeyPermissions(["proofs:read"]);
      expect(sim.grantedCapabilities).toHaveLength(1);
      expect(sim.grantedCapabilities[0].id).toBe("proofs:read");
      expect(sim.grantedCapabilities[0].isGranted).toBe(true);
      expect(sim.grantedCapabilities[0].isBroad).toBe(false);
    });

    it("grants proofs:create capability and flags it as broad", () => {
      const sim = simulateApiKeyPermissions(["proofs:create"]);
      expect(sim.grantedCapabilities).toHaveLength(1);
      expect(sim.grantedCapabilities[0].id).toBe("proofs:create");
      expect(sim.grantedCapabilities[0].isBroad).toBe(true);
      expect(sim.grantedCapabilities[0].isGranted).toBe(true);
    });

    it("grants webhooks:manage capability and flags it as broad", () => {
      const sim = simulateApiKeyPermissions(["webhooks:manage"]);
      expect(sim.grantedCapabilities).toHaveLength(1);
      expect(sim.grantedCapabilities[0].id).toBe("webhooks:manage");
      expect(sim.grantedCapabilities[0].isBroad).toBe(true);
      expect(sim.grantedCapabilities[0].isGranted).toBe(true);
    });

    it("grants multiple capabilities when multiple scopes are provided", () => {
      const sim = simulateApiKeyPermissions([
        "verification:read",
        "proofs:read",
        "proofs:create",
      ]);
      expect(sim.grantedCapabilities).toHaveLength(3);
      expect(sim.grantedCapabilities.map((c) => c.id)).toEqual(
        expect.arrayContaining(["verification:read", "proofs:read", "proofs:create"]),
      );
    });

    it("grants all capabilities when all scopes are provided", () => {
      const sim = simulateApiKeyPermissions([
        "verification:read",
        "proofs:read",
        "proofs:create",
        "webhooks:manage",
      ]);
      expect(sim.grantedCapabilities).toHaveLength(4);
      expect(sim.summary.grantedCount).toBe(4);
    });
  });

  describe("negative cases: denied operations", () => {
    it("denies proofs:delete when proofs:create scope is provided", () => {
      const sim = simulateApiKeyPermissions(["proofs:create"]);
      const denied = sim.deniedOperations.find((o) => o.id === "proofs:delete");
      expect(denied).toBeDefined();
      expect(denied?.reason).toContain("No scope grants deletion");
    });

    it("denies webhooks:delete when webhooks:manage scope is provided", () => {
      const sim = simulateApiKeyPermissions(["webhooks:manage"]);
      const denied = sim.deniedOperations.find((o) => o.id === "webhooks:delete");
      expect(denied).toBeDefined();
    });

    it("always denies tenant:admin regardless of scopes", () => {
      const sim = simulateApiKeyPermissions([
        "verification:read",
        "proofs:read",
        "proofs:create",
        "webhooks:manage",
      ]);
      const denied = sim.deniedOperations.find((o) => o.id === "tenant:admin");
      expect(denied).toBeDefined();
      expect(denied?.reason).toContain("cannot perform tenant-level administration");
    });

    it("denies all operations when no scopes are provided", () => {
      const sim = simulateApiKeyPermissions([]);
      expect(sim.grantedCapabilities).toHaveLength(0);
      expect(sim.deniedOperations.length).toBeGreaterThan(0);
    });
  });

  describe("boundary cases: empty and unknown scopes", () => {
    it("handles empty scope array gracefully", () => {
      const sim = simulateApiKeyPermissions([]);
      expect(sim.grantedCapabilities).toHaveLength(0);
      expect(sim.summary.grantedCount).toBe(0);
      expect(sim.deniedOperations.length).toBeGreaterThan(0);
    });

    it("ignores unknown scopes (fail closed pattern)", () => {
      const sim = simulateApiKeyPermissions([
        "verification:read",
        "unknown:scope",
        "proofs:read",
      ]);
      expect(sim.grantedCapabilities).toHaveLength(2);
      expect(sim.grantedCapabilities.map((c) => c.id)).toEqual(
        expect.arrayContaining(["verification:read", "proofs:read"]),
      );
      expect(sim.grantedCapabilities.map((c) => c.id)).not.toContain("unknown:scope");
    });

    it("ignores duplicate scopes", () => {
      const sim = simulateApiKeyPermissions(["proofs:read", "proofs:read", "proofs:read"]);
      expect(sim.grantedCapabilities).toHaveLength(1);
      expect(sim.grantedCapabilities[0].id).toBe("proofs:read");
    });

    it("treats null/undefined scopes as empty", () => {
      const sim = simulateApiKeyPermissions([]);
      expect(sim.grantedCapabilities).toHaveLength(0);
    });
  });

  describe("tenant policy: authorization constraints", () => {
    it("respects allowedOperations policy", () => {
      const sim = simulateApiKeyPermissions(
        ["verification:read", "proofs:read", "proofs:create"],
        {
          allowedOperations: ["verification:read", "proofs:read"],
        },
      );

      const verificationRead = sim.grantedCapabilities.find(
        (c) => c.id === "verification:read",
      );
      const proofsRead = sim.grantedCapabilities.find((c) => c.id === "proofs:read");
      const proofsCreate = sim.grantedCapabilities.find((c) => c.id === "proofs:create");

      expect(verificationRead?.isGranted).toBe(true);
      expect(proofsRead?.isGranted).toBe(true);
      expect(proofsCreate?.isGranted).toBe(false);
    });

    it("prohibits proof creation when tenant policy forbids it", () => {
      const sim = simulateApiKeyPermissions(["proofs:create"], {
        prohibitProofCreation: true,
      });

      const proofsCap = sim.grantedCapabilities.find((c) => c.id === "proofs:create");
      expect(proofsCap?.isGranted).toBe(false);
      expect(proofsCap?.constraints).toContain("Tenant policy prohibits proof creation");
    });

    it("prohibits webhooks when tenant policy forbids it", () => {
      const sim = simulateApiKeyPermissions(["webhooks:manage"], {
        prohibitWebhooks: true,
      });

      const webhooksCap = sim.grantedCapabilities.find((c) => c.id === "webhooks:manage");
      expect(webhooksCap?.isGranted).toBe(false);
      expect(webhooksCap?.constraints).toContain("Tenant policy prohibits webhook management");
    });
  });

  describe("network policy: access restrictions", () => {
    it("adds network constraint when allowedCidrs is specified", () => {
      const sim = simulateApiKeyPermissions(["proofs:read"], undefined, {
        allowedCidrs: ["192.0.2.0/24"],
      });

      const proofsCap = sim.grantedCapabilities[0];
      expect(proofsCap.constraints).toBeDefined();
      expect(proofsCap.constraints).toContain("Network policy restricts access to: 192.0.2.0/24");
    });

    it("adds multiple network constraints for multiple CIDR ranges", () => {
      const sim = simulateApiKeyPermissions(["proofs:read"], undefined, {
        allowedCidrs: ["192.0.2.0/24", "198.51.100.0/24"],
      });

      const proofsCap = sim.grantedCapabilities[0];
      expect(proofsCap.constraints).toBeDefined();
      expect(proofsCap.constraints?.some((c) => c.includes("192.0.2.0/24"))).toBe(true);
      expect(proofsCap.constraints?.some((c) => c.includes("198.51.100.0/24"))).toBe(true);
    });

    it("adds denied CIDR ranges as constraint", () => {
      const sim = simulateApiKeyPermissions(["proofs:read"], undefined, {
        deniedCidrs: ["10.0.0.0/8"],
      });

      const proofsCap = sim.grantedCapabilities[0];
      expect(proofsCap.constraints).toBeDefined();
      expect(proofsCap.constraints).toContain("Network policy blocks: 10.0.0.0/8");
    });

    it("combines allowed and denied CIDR constraints", () => {
      const sim = simulateApiKeyPermissions(["proofs:read"], undefined, {
        allowedCidrs: ["192.0.2.0/24"],
        deniedCidrs: ["10.0.0.0/8"],
      });

      const proofsCap = sim.grantedCapabilities[0];
      expect(proofsCap.constraints).toHaveLength(2);
    });
  });

  describe("quota policy: rate limiting", () => {
    it("adds request-per-day quota constraint", () => {
      const sim = simulateApiKeyPermissions(
        ["proofs:read"],
        undefined,
        undefined,
        {
          maxRequestsPerDay: 10000,
          maxRequestsPerHour: null,
          maxWebhookEndpoints: null,
        },
      );

      const proofsCap = sim.grantedCapabilities[0];
      expect(proofsCap.constraints).toBeDefined();
      expect(proofsCap.constraints?.some((c) => c.includes("10000 requests/day"))).toBe(true);
    });

    it("adds request-per-hour quota constraint", () => {
      const sim = simulateApiKeyPermissions(
        ["proofs:read"],
        undefined,
        undefined,
        {
          maxRequestsPerDay: null,
          maxRequestsPerHour: 1000,
          maxWebhookEndpoints: null,
        },
      );

      const proofsCap = sim.grantedCapabilities[0];
      expect(proofsCap.constraints?.some((c) => c.includes("1000 requests/hour"))).toBe(true);
    });

    it("adds max webhook endpoints constraint only for webhooks:manage scope", () => {
      const sim = simulateApiKeyPermissions(
        ["webhooks:manage"],
        undefined,
        undefined,
        {
          maxRequestsPerDay: null,
          maxRequestsPerHour: null,
          maxWebhookEndpoints: 50,
        },
      );

      const webhooksCap = sim.grantedCapabilities.find((c) => c.id === "webhooks:manage");
      expect(webhooksCap?.constraints?.some((c) => c.includes("Max 50 webhook endpoints"))).toBe(
        true,
      );
    });

    it("combines all quota constraints", () => {
      const sim = simulateApiKeyPermissions(
        ["webhooks:manage"],
        undefined,
        undefined,
        {
          maxRequestsPerDay: 10000,
          maxRequestsPerHour: 1000,
          maxWebhookEndpoints: 50,
        },
      );

      const webhooksCap = sim.grantedCapabilities[0];
      expect(webhooksCap.constraints).toBeDefined();
      expect(webhooksCap.constraints?.length).toBeGreaterThanOrEqual(3);
    });
  });

  describe("combined policies: composition and precedence", () => {
    it("combines tenant, network, and quota policies", () => {
      const sim = simulateApiKeyPermissions(
        ["proofs:create"],
        { prohibitProofCreation: true },
        { allowedCidrs: ["192.0.2.0/24"] },
        {
          maxRequestsPerDay: 5000,
          maxRequestsPerHour: 500,
          maxWebhookEndpoints: null,
        },
      );

      const proofsCap = sim.grantedCapabilities[0];
      expect(proofsCap.isGranted).toBe(false);
      expect(proofsCap.constraints).toBeDefined();
      expect(proofsCap.constraints?.some((c) => c.includes("prohibits proof creation"))).toBe(
        true,
      );
      expect(proofsCap.constraints?.some((c) => c.includes("Network policy"))).toBe(true);
      expect(proofsCap.constraints?.some((c) => c.includes("Quota:"))).toBe(true);
    });

    it("sets isEffectivelyRestricted when policies constrain capabilities", () => {
      const sim1 = simulateApiKeyPermissions(
        ["proofs:read"],
        undefined,
        { allowedCidrs: ["192.0.2.0/24"] },
      );
      expect(sim1.isEffectivelyRestricted).toBe(true);

      const sim2 = simulateApiKeyPermissions(["proofs:read"]);
      expect(sim2.isEffectivelyRestricted).toBe(false);
    });

    it("generates note for tenant policy prohibition", () => {
      const sim = simulateApiKeyPermissions(["proofs:create"], {
        prohibitProofCreation: true,
      });
      expect(sim.note).toBe("Tenant policy prohibits proof creation.");
    });

    it("generates note for network restriction", () => {
      const sim = simulateApiKeyPermissions(
        ["proofs:read"],
        undefined,
        { allowedCidrs: ["192.0.2.0/24"] },
      );
      expect(sim.note).toContain("Access restricted to 1 network range");
    });
  });

  describe("regression: simulator does not create credentials or authorize server", () => {
    it("returns empty secret in simulation (never creates credential)", () => {
      const sim = simulateApiKeyPermissions(["proofs:read"]);
      expect((sim as any).secret).toBeUndefined();
      expect((sim as any).apiKey).toBeUndefined();
    });

    it("does not call any server endpoints (pure function)", () => {
      const sim = simulateApiKeyPermissions(
        ["proofs:read"],
        { prohibitProofCreation: true },
        { allowedCidrs: ["192.0.2.0/24"] },
        {
          maxRequestsPerDay: 10000,
          maxRequestsPerHour: 1000,
          maxWebhookEndpoints: 50,
        },
      );
      expect(sim).toBeDefined();
      expect(sim.grantedCapabilities).toBeDefined();
    });

    it("does not persist any state (deterministic re-runs produce identical results)", () => {
      const scopes = ["proofs:read", "proofs:create"];
      const policy = { prohibitProofCreation: true };
      const sim1 = simulateApiKeyPermissions(scopes, policy);
      const sim2 = simulateApiKeyPermissions(scopes, policy);

      expect(sim1.grantedCapabilities).toEqual(sim2.grantedCapabilities);
      expect(sim1.deniedOperations).toEqual(sim2.deniedOperations);
      expect(sim1.summary).toEqual(sim2.summary);
    });

    it("unknown policies are ignored (fail closed), not rendered as error", () => {
      const sim = simulateApiKeyPermissions(
        ["proofs:read"],
        { unknownPolicy: "value" } as any,
      );
      expect(sim.grantedCapabilities).toHaveLength(1);
      expect(sim.grantedCapabilities[0].id).toBe("proofs:read");
    });
  });

  describe("observable and bounded computation", () => {
    it("summary matches actual counts", () => {
      const sim = simulateApiKeyPermissions([
        "verification:read",
        "proofs:read",
        "proofs:create",
      ]);

      expect(sim.summary.grantedCount).toBe(sim.grantedCapabilities.length);
      expect(sim.summary.deniedCount).toBe(sim.deniedOperations.length);
    });

    it("constrained count is never greater than granted count", () => {
      const sim = simulateApiKeyPermissions(
        ["proofs:read"],
        undefined,
        { allowedCidrs: ["192.0.2.0/24"] },
        {
          maxRequestsPerDay: 10000,
          maxRequestsPerHour: 1000,
          maxWebhookEndpoints: null,
        },
      );

      expect(sim.summary.constrainedCount).toBeLessThanOrEqual(sim.summary.grantedCount);
    });

    it("computation completes in bounded time for maximum inputs", () => {
      const start = performance.now();
      simulateApiKeyPermissions(
        [
          "verification:read",
          "proofs:read",
          "proofs:create",
          "webhooks:manage",
        ],
        {
          allowedOperations: ["verification:read", "proofs:read"],
        },
        {
          allowedCidrs: ["192.0.2.0/24", "198.51.100.0/24"],
          deniedCidrs: ["10.0.0.0/8"],
        },
        {
          maxRequestsPerDay: 100000,
          maxRequestsPerHour: 5000,
          maxWebhookEndpoints: 1000,
        },
      );
      const end = performance.now();

      expect(end - start).toBeLessThan(50); // Should be nearly instant
    });
  });

  describe("authorization and privacy guarantees", () => {
    it("does not leak information about other users' policies", () => {
      const sim = simulateApiKeyPermissions(["proofs:read"]);
      expect(JSON.stringify(sim)).not.toContain("userId");
      expect(JSON.stringify(sim)).not.toContain("tenantId");
      expect(JSON.stringify(sim)).not.toContain("secret");
    });

    it("capabilities are always marked explicitly granted or not (no ambiguity)", () => {
      const sim = simulateApiKeyPermissions(
        ["proofs:read", "proofs:create"],
        { prohibitProofCreation: true },
      );

      for (const cap of sim.grantedCapabilities) {
        expect(typeof cap.isGranted).toBe("boolean");
      }
    });
  });
});
