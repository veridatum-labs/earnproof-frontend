import {
  estimateClassEligibility,
  evaluateCleanupReadiness,
  isRecordEligible,
  isWellFormedRetentionCleanupPreview,
  previewIsUsable,
  sampleRetentionCleanupPreview,
} from "@/lib/api/retention-cleanup";

const NOW = new Date("2026-01-01T00:05:00.000Z");

function readiness(
  overrides: Partial<Parameters<typeof evaluateCleanupReadiness>[0]> = {},
) {
  return evaluateCleanupReadiness({
    preview: sampleRetentionCleanupPreview(),
    organizationId: "org-1",
    actorIsAdmin: true,
    currentPolicyVersion: 3,
    acknowledgedIrreversibleEffects: true,
    now: NOW,
    ...overrides,
  });
}

describe("cutoff boundary", () => {
  it("strictly older than cutoff is eligible; exactly at cutoff is retained", () => {
    expect(isRecordEligible("2025-10-02T23:59:59.999Z", "2025-10-03T00:00:00.000Z")).toBe(
      true,
    );
    expect(isRecordEligible("2025-10-03T00:00:00.000Z", "2025-10-03T00:00:00.000Z")).toBe(
      false,
    );
    expect(isRecordEligible("not-a-date", "2025-10-03T00:00:00.000Z")).toBe(false);
  });

  it("legal holds are excluded even when past cutoff", () => {
    const estimate = estimateClassEligibility({
      recordClass: "exports",
      cutoffAt: "2025-10-03T00:00:00.000Z",
      records: [
        { createdAt: "2025-01-01T00:00:00.000Z" },
        { createdAt: "2025-01-01T00:00:00.000Z", legalHold: true },
        { createdAt: "2025-10-03T00:00:00.000Z" },
        { createdAt: "2025-12-01T00:00:00.000Z" },
      ],
    });
    expect(estimate).toEqual({
      estimatedEligibleCount: 1,
      legalHoldExcludedCount: 1,
      retainedCount: 2,
    });
  });
});

describe("evaluateCleanupReadiness", () => {
  it("is ready when fresh, policy-current, admin, and acknowledged", () => {
    const result = readiness();
    expect(result.ready).toBe(true);
    expect(result.totalEligible).toBe(128);
    expect(result.totalLegalHoldExcluded).toBe(7);
  });

  it("cannot be reused after a policy change", () => {
    const result = readiness({ currentPolicyVersion: 4 });
    expect(result.ready).toBe(false);
    expect(result.blockers.some((b) => b.includes("cannot be reused"))).toBe(true);
  });

  it("fails closed on stale preview, wrong tenant, non-admin, no acknowledgement", () => {
    expect(
      readiness({ now: new Date("2026-01-01T00:15:00.000Z") }).blockers.some((b) =>
        b.includes("stale"),
      ),
    ).toBe(true);
    expect(readiness({ organizationId: "org-2" }).ready).toBe(false);
    expect(readiness({ actorIsAdmin: false }).ready).toBe(false);
    expect(readiness({ acknowledgedIrreversibleEffects: false }).ready).toBe(false);
  });

  it("blocks when nothing is eligible", () => {
    const preview = sampleRetentionCleanupPreview();
    preview.classes = preview.classes.map((entry) => ({
      ...entry,
      estimatedEligibleCount: 0,
    }));
    const result = readiness({ preview });
    expect(result.ready).toBe(false);
    expect(result.blockers.some((b) => b.includes("Nothing is eligible"))).toBe(true);
  });
});

describe("previewIsUsable and shape guard", () => {
  it("exact expiry is stale; over-long lifetimes are rejected", () => {
    const preview = sampleRetentionCleanupPreview();
    expect(previewIsUsable(preview, NOW)).toBe(true);
    expect(previewIsUsable(preview, new Date("2026-01-01T00:15:00.000Z"))).toBe(false);
    expect(
      previewIsUsable(
        sampleRetentionCleanupPreview({ expiresAt: "2026-01-01T02:00:00.000Z" }),
        NOW,
      ),
    ).toBe(false);
  });

  it("rejects payload-carrying or duplicate-class previews", () => {
    expect(isWellFormedRetentionCleanupPreview(sampleRetentionCleanupPreview())).toBe(
      true,
    );
    const smuggled = sampleRetentionCleanupPreview();
    smuggled.classes = [
      {
        ...smuggled.classes[0]!,
        // @ts-expect-error deliberate payload smuggling
        samplePayload: "deleted content",
      },
    ];
    expect(isWellFormedRetentionCleanupPreview(smuggled)).toBe(false);

    const duplicated = sampleRetentionCleanupPreview();
    duplicated.classes = [duplicated.classes[0]!, duplicated.classes[0]!];
    expect(isWellFormedRetentionCleanupPreview(duplicated)).toBe(false);
  });
});
