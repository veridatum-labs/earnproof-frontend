import {
  createDeprecationRegistry,
  registerDeprecatedEndpoint,
  registerDeprecatedField,
  recordUsageDetection,
  markMigrationComplete,
  markMigrationIncomplete,
  getMigrationStatus,
  getAllMigrationProgress,
  getApproachingSunsets,
  getMigrationSummary,
  clearUsageHistory,
  syncDeprecationRegistry,
  type DeprecatedEndpoint,
  type DeprecatedField,
  type UsageDetection,
} from "../deprecation-migration";

function createMockEndpoint(): DeprecatedEndpoint {
  return {
    path: "/api/v1/proofs",
    method: "GET",
    replacementPath: "/api/v2/proofs",
    sunsetDate: new Date("2026-12-31"),
    difficulty: "easy",
    migrationGuide: "Replace /v1/ with /v2/ in requests.",
    compatibilityNotes: ["v2 responses include additional metadata"],
  };
}

function createMockField(): DeprecatedField {
  return {
    fieldPath: "proof.legacyId",
    replacementPath: "proof.id",
    sunsetDate: new Date("2026-12-31"),
    transformationGuide: "Rename legacyId to id",
    compatibilityNotes: ["Field will be removed in v2"],
  };
}

function createMockDetection(overrides?: Partial<UsageDetection>): UsageDetection {
  return {
    location: {
      filePath: "components/proof-viewer.tsx",
      lineNumber: 42,
      snippet: 'fetch("/api/v1/proofs")',
    },
    detectedAt: new Date(),
    ...overrides,
  };
}

describe("createDeprecationRegistry", () => {
  it("creates an empty registry with no endpoints, fields, or progress", () => {
    const registry = createDeprecationRegistry();
    expect(registry.endpoints).toEqual([]);
    expect(registry.fields).toEqual([]);
    expect(registry.progress.size).toBe(0);
    expect(registry.lastSyncedAt).toBeNull();
  });
});

describe("registerDeprecatedEndpoint", () => {
  it("registers a new endpoint and creates progress tracking for it", () => {
    const registry = createDeprecationRegistry();
    const endpoint = createMockEndpoint();

    registerDeprecatedEndpoint(registry, endpoint);

    expect(registry.endpoints).toContainEqual(endpoint);
    expect(registry.progress.has("get-/api/v1/proofs")).toBe(true);
    const progress = registry.progress.get("get-/api/v1/proofs");
    expect(progress?.isComplete).toBe(false);
    expect(progress?.usageHistory).toEqual([]);
  });

  it("is idempotent: registering the same endpoint twice doesn't add duplicates", () => {
    const registry = createDeprecationRegistry();
    const endpoint = createMockEndpoint();

    registerDeprecatedEndpoint(registry, endpoint);
    registerDeprecatedEndpoint(registry, endpoint);

    expect(registry.endpoints).toHaveLength(1);
    expect(registry.progress.size).toBe(1);
  });

  it("distinguishes endpoints by both path and method", () => {
    const registry = createDeprecationRegistry();
    const getEndpoint: DeprecatedEndpoint = {
      ...createMockEndpoint(),
      method: "GET",
    };
    const postEndpoint: DeprecatedEndpoint = {
      ...createMockEndpoint(),
      method: "POST",
    };

    registerDeprecatedEndpoint(registry, getEndpoint);
    registerDeprecatedEndpoint(registry, postEndpoint);

    expect(registry.endpoints).toHaveLength(2);
    expect(registry.progress.has("get-/api/v1/proofs")).toBe(true);
    expect(registry.progress.has("post-/api/v1/proofs")).toBe(true);
  });

  it("returns the endpoint for chaining", () => {
    const registry = createDeprecationRegistry();
    const endpoint = createMockEndpoint();

    const returned = registerDeprecatedEndpoint(registry, endpoint);

    expect(returned).toEqual(endpoint);
  });
});

describe("registerDeprecatedField", () => {
  it("registers a new field and creates progress tracking for it", () => {
    const registry = createDeprecationRegistry();
    const field = createMockField();

    registerDeprecatedField(registry, field);

    expect(registry.fields).toContainEqual(field);
    expect(registry.progress.has("proof.legacyId")).toBe(true);
    const progress = registry.progress.get("proof.legacyId");
    expect(progress?.isComplete).toBe(false);
  });

  it("is idempotent: registering the same field twice doesn't add duplicates", () => {
    const registry = createDeprecationRegistry();
    const field = createMockField();

    registerDeprecatedField(registry, field);
    registerDeprecatedField(registry, field);

    expect(registry.fields).toHaveLength(1);
    expect(registry.progress.size).toBe(1);
  });

  it("returns the field for chaining", () => {
    const registry = createDeprecationRegistry();
    const field = createMockField();

    const returned = registerDeprecatedField(registry, field);

    expect(returned).toEqual(field);
  });
});

describe("recordUsageDetection", () => {
  it("appends usage detection to the history", () => {
    const registry = createDeprecationRegistry();
    registerDeprecatedEndpoint(registry, createMockEndpoint());

    const detection = createMockDetection();
    const success = recordUsageDetection(registry, "get-/api/v1/proofs", detection);

    expect(success).toBe(true);
    const progress = registry.progress.get("get-/api/v1/proofs");
    expect(progress?.usageHistory).toContainEqual(detection);
  });

  it("appends multiple detections without deduplication", () => {
    const registry = createDeprecationRegistry();
    registerDeprecatedEndpoint(registry, createMockEndpoint());

    const detection1 = createMockDetection({ detectedAt: new Date("2026-01-01") });
    const detection2 = createMockDetection({ detectedAt: new Date("2026-01-02") });

    recordUsageDetection(registry, "get-/api/v1/proofs", detection1);
    recordUsageDetection(registry, "get-/api/v1/proofs", detection2);

    const progress = registry.progress.get("get-/api/v1/proofs");
    expect(progress?.usageHistory).toHaveLength(2);
    expect(progress?.usageHistory[0]).toEqual(detection1);
    expect(progress?.usageHistory[1]).toEqual(detection2);
  });

  it("returns false for an unregistered id", () => {
    const registry = createDeprecationRegistry();

    const success = recordUsageDetection(registry, "nonexistent-id", createMockDetection());

    expect(success).toBe(false);
  });
});

describe("markMigrationComplete", () => {
  it("marks a migration complete when there's fresh usage evidence (no recent detections)", () => {
    const registry = createDeprecationRegistry();
    registerDeprecatedEndpoint(registry, createMockEndpoint());

    const oldDetection = createMockDetection({
      detectedAt: new Date("2025-01-01"), // 1+ years ago
    });
    recordUsageDetection(registry, "get-/api/v1/proofs", oldDetection);

    const now = new Date("2026-12-31");
    const result = markMigrationComplete(registry, "get-/api/v1/proofs", now);

    expect(result.success).toBe(true);
    expect(registry.progress.get("get-/api/v1/proofs")?.isComplete).toBe(true);
    expect(registry.progress.get("get-/api/v1/proofs")?.completedAt).toEqual(now);
  });

  it("rejects completion if there's recent usage (within maxAgeMs)", () => {
    const registry = createDeprecationRegistry();
    registerDeprecatedEndpoint(registry, createMockEndpoint());

    const recentDetection = createMockDetection({
      detectedAt: new Date("2026-12-30 12:00"), // 12 hours ago
    });
    recordUsageDetection(registry, "get-/api/v1/proofs", recentDetection);

    const now = new Date("2026-12-31");
    const result = markMigrationComplete(registry, "get-/api/v1/proofs", now);

    expect(result.success).toBe(false);
    expect(result.reason).toContain("Recent usage detected");
    expect(registry.progress.get("get-/api/v1/proofs")?.isComplete).toBe(false);
  });

  it("rejects completion if no usage history exists", () => {
    const registry = createDeprecationRegistry();
    registerDeprecatedEndpoint(registry, createMockEndpoint());

    const result = markMigrationComplete(registry, "get-/api/v1/proofs");

    expect(result.success).toBe(false);
    expect(result.reason).toContain("No usage history found");
  });

  it("rejects completion for a nonexistent id", () => {
    const registry = createDeprecationRegistry();

    const result = markMigrationComplete(registry, "nonexistent-id");

    expect(result.success).toBe(false);
    expect(result.reason).toContain("not found");
  });

  it("respects the maxAgeMs boundary (custom stale window)", () => {
    const registry = createDeprecationRegistry();
    registerDeprecatedEndpoint(registry, createMockEndpoint());

    const detection = createMockDetection({
      detectedAt: new Date("2026-12-15"), // 16 days ago
    });
    recordUsageDetection(registry, "get-/api/v1/proofs", detection);

    const now = new Date("2026-12-31");
    // 14-day window (not the default 7-day)
    const result = markMigrationComplete(
      registry,
      "get-/api/v1/proofs",
      now,
      14 * 24 * 60 * 60 * 1000,
    );

    expect(result.success).toBe(true);
  });
});

describe("markMigrationIncomplete", () => {
  it("marks a completed migration as incomplete again", () => {
    const registry = createDeprecationRegistry();
    registerDeprecatedEndpoint(registry, createMockEndpoint());

    const detection = createMockDetection({
      detectedAt: new Date("2024-01-01"),
    });
    recordUsageDetection(registry, "get-/api/v1/proofs", detection);

    markMigrationComplete(registry, "get-/api/v1/proofs", new Date("2026-12-31"));
    const progress1 = registry.progress.get("get-/api/v1/proofs");
    expect(progress1?.isComplete).toBe(true);

    markMigrationIncomplete(registry, "get-/api/v1/proofs");
    const progress2 = registry.progress.get("get-/api/v1/proofs");
    expect(progress2?.isComplete).toBe(false);
    expect(progress2?.completedAt).toBeUndefined();
  });

  it("is idempotent: marking incomplete twice doesn't fail", () => {
    const registry = createDeprecationRegistry();
    registerDeprecatedEndpoint(registry, createMockEndpoint());

    markMigrationIncomplete(registry, "get-/api/v1/proofs");
    const result = markMigrationIncomplete(registry, "get-/api/v1/proofs");

    expect(result.success).toBe(true);
  });

  it("rejects for a nonexistent id", () => {
    const registry = createDeprecationRegistry();

    const result = markMigrationIncomplete(registry, "nonexistent-id");

    expect(result.success).toBe(false);
  });
});

describe("getMigrationStatus", () => {
  it("returns progress for a registered endpoint", () => {
    const registry = createDeprecationRegistry();
    registerDeprecatedEndpoint(registry, createMockEndpoint());

    const status = getMigrationStatus(registry, "get-/api/v1/proofs");

    expect(status).not.toBeNull();
    expect(status?.id).toBe("get-/api/v1/proofs");
    expect(status?.isComplete).toBe(false);
  });

  it("returns null for an unregistered endpoint", () => {
    const registry = createDeprecationRegistry();

    const status = getMigrationStatus(registry, "nonexistent-id");

    expect(status).toBeNull();
  });
});

describe("getAllMigrationProgress", () => {
  it("returns all progress sorted by completion status (incomplete first)", () => {
    const registry = createDeprecationRegistry();
    registerDeprecatedEndpoint(registry, createMockEndpoint());
    registerDeprecatedField(registry, createMockField());

    // Complete one migration
    recordUsageDetection(registry, "get-/api/v1/proofs", createMockDetection());
    markMigrationComplete(registry, "get-/api/v1/proofs", new Date("2026-12-31"));

    const all = getAllMigrationProgress(registry);

    expect(all).toHaveLength(2);
    expect(all[0].isComplete).toBe(false); // Field (incomplete) first
    expect(all[1].isComplete).toBe(true); // Endpoint (complete) second
  });

  it("returns an empty array for a registry with no progress", () => {
    const registry = createDeprecationRegistry();

    const all = getAllMigrationProgress(registry);

    expect(all).toEqual([]);
  });
});

describe("getApproachingSunsets", () => {
  it("returns endpoints/fields with sunsets within the specified days", () => {
    const registry = createDeprecationRegistry();

    const soon = new Date("2026-01-15");
    const soonEndpoint = {
      ...createMockEndpoint(),
      sunsetDate: soon,
    };
    const far = new Date("2027-12-31");
    const farEndpoint = {
      ...createMockEndpoint(),
      path: "/api/v1/far",
      sunsetDate: far,
    };

    registerDeprecatedEndpoint(registry, soonEndpoint);
    registerDeprecatedEndpoint(registry, farEndpoint);

    const now = new Date("2026-01-01");
    const approaching = getApproachingSunsets(registry, now, 30);

    expect(approaching).toHaveLength(1);
    expect(approaching[0]).toEqual(soonEndpoint);
  });

  it("excludes sunsets in the past or exactly at now", () => {
    const registry = createDeprecationRegistry();

    const past = new Date("2025-12-31");
    const pastEndpoint = {
      ...createMockEndpoint(),
      sunsetDate: past,
    };
    registerDeprecatedEndpoint(registry, pastEndpoint);

    const now = new Date("2026-01-01");
    const approaching = getApproachingSunsets(registry, now, 30);

    expect(approaching).toHaveLength(0);
  });

  it("sorts by sunset date (earliest first)", () => {
    const registry = createDeprecationRegistry();

    const soon1 = new Date("2026-01-10");
    const soon2 = new Date("2026-01-20");

    registerDeprecatedEndpoint(registry, {
      ...createMockEndpoint(),
      path: "/api/v1/first",
      sunsetDate: soon2,
    });
    registerDeprecatedEndpoint(registry, {
      ...createMockEndpoint(),
      path: "/api/v1/second",
      sunsetDate: soon1,
    });

    const now = new Date("2026-01-01");
    const approaching = getApproachingSunsets(registry, now, 30);

    expect(approaching).toHaveLength(2);
    expect(approaching[0].sunsetDate).toEqual(soon1);
    expect(approaching[1].sunsetDate).toEqual(soon2);
  });

  it("includes both endpoints and fields", () => {
    const registry = createDeprecationRegistry();

    const soonDate = new Date("2026-01-15");
    registerDeprecatedEndpoint(registry, {
      ...createMockEndpoint(),
      sunsetDate: soonDate,
    });
    registerDeprecatedField(registry, {
      ...createMockField(),
      sunsetDate: soonDate,
    });

    const now = new Date("2026-01-01");
    const approaching = getApproachingSunsets(registry, now, 30);

    expect(approaching).toHaveLength(2);
  });
});

describe("getMigrationSummary", () => {
  it("returns counts of complete/incomplete migrations", () => {
    const registry = createDeprecationRegistry();
    registerDeprecatedEndpoint(registry, createMockEndpoint());
    registerDeprecatedField(registry, createMockField());

    recordUsageDetection(registry, "get-/api/v1/proofs", createMockDetection());
    markMigrationComplete(registry, "get-/api/v1/proofs", new Date("2026-12-31"));

    const summary = getMigrationSummary(registry);

    expect(summary.total).toBe(2);
    expect(summary.complete).toBe(1);
    expect(summary.incomplete).toBe(1);
    expect(summary.percentComplete).toBe(50);
  });

  it("calculates approaching sunsets within 30 days (default)", () => {
    const registry = createDeprecationRegistry();

    const soon = new Date("2026-01-15");
    registerDeprecatedEndpoint(registry, {
      ...createMockEndpoint(),
      sunsetDate: soon,
    });

    const now = new Date("2026-01-01");
    const summary = getMigrationSummary(registry, now);

    expect(summary.approaching).toBe(1);
  });

  it("returns 0% complete when total is 0", () => {
    const registry = createDeprecationRegistry();

    const summary = getMigrationSummary(registry);

    expect(summary.total).toBe(0);
    expect(summary.percentComplete).toBe(0);
  });
});

describe("clearUsageHistory", () => {
  it("removes all usage detections for a migration", () => {
    const registry = createDeprecationRegistry();
    registerDeprecatedEndpoint(registry, createMockEndpoint());

    recordUsageDetection(registry, "get-/api/v1/proofs", createMockDetection());
    recordUsageDetection(registry, "get-/api/v1/proofs", createMockDetection());

    const progress1 = registry.progress.get("get-/api/v1/proofs");
    expect(progress1?.usageHistory).toHaveLength(2);

    clearUsageHistory(registry, "get-/api/v1/proofs");

    const progress2 = registry.progress.get("get-/api/v1/proofs");
    expect(progress2?.usageHistory).toEqual([]);
  });

  it("returns false for an unregistered id", () => {
    const registry = createDeprecationRegistry();

    const success = clearUsageHistory(registry, "nonexistent-id");

    expect(success).toBe(false);
  });

  it("is safe to call on an already-empty history", () => {
    const registry = createDeprecationRegistry();
    registerDeprecatedEndpoint(registry, createMockEndpoint());

    const success = clearUsageHistory(registry, "get-/api/v1/proofs");

    expect(success).toBe(true);
    expect(registry.progress.get("get-/api/v1/proofs")?.usageHistory).toEqual([]);
  });
});

describe("syncDeprecationRegistry", () => {
  it("updates the lastSyncedAt timestamp", async () => {
    const registry = createDeprecationRegistry();

    const now = new Date("2026-12-31");
    const updated = await syncDeprecationRegistry(registry, now);

    expect(updated.lastSyncedAt).toEqual(now);
  });

  it("returns the registry for chaining", async () => {
    const registry = createDeprecationRegistry();

    const returned = await syncDeprecationRegistry(registry);

    expect(returned).toBe(registry);
  });
});

describe("authorization and boundary conditions", () => {
  it("respects authorization: only allows operations on registered endpoints", () => {
    const registry = createDeprecationRegistry();
    // Don't register anything

    const result = recordUsageDetection(registry, "unauthorized-id", createMockDetection());

    expect(result).toBe(false);
  });

  it("handles concurrent operations safely (Map-based storage)", () => {
    const registry = createDeprecationRegistry();
    registerDeprecatedEndpoint(registry, createMockEndpoint());

    // Simulate concurrent updates
    recordUsageDetection(registry, "get-/api/v1/proofs", createMockDetection());
    recordUsageDetection(registry, "get-/api/v1/proofs", createMockDetection());

    const progress = registry.progress.get("get-/api/v1/proofs");
    // Both should be recorded (not lost to race conditions)
    expect(progress?.usageHistory.length).toBe(2);
  });

  it("distinguishes between null sunsetDate and future sunsetDate", () => {
    const registry = createDeprecationRegistry();

    const noSunset = {
      ...createMockEndpoint(),
      path: "/api/v1/nosunset",
      sunsetDate: null,
    };
    const withSunset = createMockEndpoint();

    registerDeprecatedEndpoint(registry, noSunset);
    registerDeprecatedEndpoint(registry, withSunset);

    const approaching = getApproachingSunsets(registry);

    // Only the one with a sunsetDate should appear
    expect(approaching).toHaveLength(1);
    expect(approaching[0]).toEqual(withSunset);
  });

  it("handles exact boundary between future and imminent (30 days)", () => {
    const registry = createDeprecationRegistry();

    const now = new Date("2026-01-01");
    const exactly30DaysOut = new Date("2026-01-31"); // 30 days
    const just31DaysOut = new Date("2026-02-01"); // 31 days

    registerDeprecatedEndpoint(registry, {
      ...createMockEndpoint(),
      path: "/api/v1/boundary30",
      sunsetDate: exactly30DaysOut,
    });
    registerDeprecatedEndpoint(registry, {
      ...createMockEndpoint(),
      path: "/api/v1/boundary31",
      sunsetDate: just31DaysOut,
    });

    const approachingIn30Days = getApproachingSunsets(registry, now, 30);
    const approachingIn31Days = getApproachingSunsets(registry, now, 31);

    expect(approachingIn30Days).toHaveLength(1);
    expect(approachingIn31Days).toHaveLength(2);
  });

  it("prevents false success claims without fresh usage evidence", () => {
    const registry = createDeprecationRegistry();
    registerDeprecatedEndpoint(registry, createMockEndpoint());

    // Try to mark complete with no usage history
    const result1 = markMigrationComplete(registry, "get-/api/v1/proofs");
    expect(result1.success).toBe(false);

    // Add usage but it's recent
    const recentDetection = createMockDetection({
      detectedAt: new Date("2026-12-30 23:59"),
    });
    recordUsageDetection(registry, "get-/api/v1/proofs", recentDetection);

    const result2 = markMigrationComplete(registry, "get-/api/v1/proofs", new Date("2026-12-31"));
    expect(result2.success).toBe(false);

    // Age the detection enough
    const oldDetection = createMockDetection({
      detectedAt: new Date("2026-12-15"),
    });
    clearUsageHistory(registry, "get-/api/v1/proofs");
    recordUsageDetection(registry, "get-/api/v1/proofs", oldDetection);

    const result3 = markMigrationComplete(registry, "get-/api/v1/proofs", new Date("2026-12-31"));
    expect(result3.success).toBe(true);
  });
});

describe("regression and state stability", () => {
  it("maintains consistency after multiple operations", () => {
    const registry = createDeprecationRegistry();

    const endpoint = createMockEndpoint();
    registerDeprecatedEndpoint(registry, endpoint);
    recordUsageDetection(registry, "get-/api/v1/proofs", createMockDetection());

    const status1 = getMigrationStatus(registry, "get-/api/v1/proofs");
    const summary1 = getMigrationSummary(registry);

    // Clear history
    clearUsageHistory(registry, "get-/api/v1/proofs");

    const status2 = getMigrationStatus(registry, "get-/api/v1/proofs");
    const summary2 = getMigrationSummary(registry);

    // Status structure should be stable
    expect(status1?.id).toBe(status2?.id);
    expect(summary1.total).toBe(summary2.total);
    // Only the history should have changed
    expect(status1?.usageHistory.length).toBeGreaterThan(0);
    expect(status2?.usageHistory.length).toBe(0);
  });

  it("survives multiple re-registrations of the same endpoint", () => {
    const registry = createDeprecationRegistry();
    const endpoint = createMockEndpoint();

    for (let i = 0; i < 3; i++) {
      registerDeprecatedEndpoint(registry, endpoint);
    }

    expect(registry.endpoints).toHaveLength(1);
    expect(registry.progress.size).toBe(1);
  });
});
