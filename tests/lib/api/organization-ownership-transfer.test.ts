import {
  evaluateTransferReadiness,
  isWellFormedOwnershipTransferPreview,
  previewIsFresh,
  sampleOwnershipTransferPreview,
  summarizePreview,
} from "@/lib/api/organization-ownership-transfer";

const NOW = new Date("2026-01-01T00:05:00.000Z");

function readiness(
  overrides: Partial<Parameters<typeof evaluateTransferReadiness>[0]> = {},
) {
  return evaluateTransferReadiness({
    preview: sampleOwnershipTransferPreview(),
    organizationId: "org-1",
    actorId: "member-owner",
    actorIsCurrentOwner: true,
    targetIsEligibleMember: true,
    currentStateVersion: 7,
    acknowledgedCategories: ["billing", "recovery"],
    now: NOW,
    ...overrides,
  });
}

describe("previewIsFresh", () => {
  it("is fresh inside the window and stale at exact expiry", () => {
    const preview = sampleOwnershipTransferPreview();
    expect(previewIsFresh(preview, NOW)).toBe(true);
    expect(previewIsFresh(preview, new Date("2026-01-01T00:10:00.000Z"))).toBe(false);
    expect(previewIsFresh(preview, new Date("2025-12-31T23:59:59.000Z"))).toBe(false);
  });

  it("rejects previews claiming a longer-than-allowed lifetime", () => {
    const preview = sampleOwnershipTransferPreview({
      expiresAt: "2026-01-01T01:00:00.000Z",
    });
    expect(previewIsFresh(preview, NOW)).toBe(false);
  });
});

describe("evaluateTransferReadiness", () => {
  it("is ready when fresh, unblocked, and acknowledged", () => {
    const result = readiness();
    expect(result.ready).toBe(true);
    expect(result.blockers).toEqual([]);
  });

  it("requires billing and recovery acknowledgement", () => {
    const result = readiness({ acknowledgedCategories: [] });
    expect(result.ready).toBe(false);
    expect(result.acknowledgementsRequired).toEqual(["billing", "recovery"]);
  });

  it("fails closed on stale preview and state drift", () => {
    expect(
      readiness({ now: new Date("2026-01-01T00:10:00.000Z") }).blockers.some((b) =>
        b.includes("stale"),
      ),
    ).toBe(true);
    expect(
      readiness({ currentStateVersion: 8 }).blockers.some((b) =>
        b.includes("state changed"),
      ),
    ).toBe(true);
  });

  it("fails closed on wrong organization, non-owner, self-transfer, ineligible target", () => {
    expect(readiness({ organizationId: "org-2" }).ready).toBe(false);
    expect(readiness({ actorIsCurrentOwner: false }).ready).toBe(false);
    expect(readiness({ actorId: "member-successor" }).ready).toBe(false);
    expect(
      readiness({
        preview: sampleOwnershipTransferPreview({ targetOwnerId: "member-owner" }),
      }).ready,
    ).toBe(false);
    expect(readiness({ targetIsEligibleMember: false }).ready).toBe(false);
  });

  it("blocking items such as legal holds prevent confirmation", () => {
    const preview = sampleOwnershipTransferPreview();
    preview.items = preview.items.map((item) =>
      item.category === "legal-holds"
        ? { ...item, count: 1, summary: "1 legal hold blocks transfer.", blocking: true }
        : item,
    );
    const result = readiness({ preview });
    expect(result.ready).toBe(false);
    expect(result.blockers).toContain("1 legal hold blocks transfer.");
  });
});

describe("summarizePreview and shape guard", () => {
  it("totals every category in order", () => {
    const summary = summarizePreview(sampleOwnershipTransferPreview());
    expect(summary.map((s) => s.category)).toEqual([
      "approvals",
      "billing",
      "recovery",
      "integrations",
      "keys",
      "legal-holds",
      "pending-operations",
    ]);
    expect(summary.find((s) => s.category === "keys")?.count).toBe(4);
  });

  it("rejects payload-smuggling and malformed items", () => {
    expect(isWellFormedOwnershipTransferPreview(sampleOwnershipTransferPreview())).toBe(
      true,
    );
    const smuggled = sampleOwnershipTransferPreview();
    smuggled.items = [
      {
        category: "keys",
        count: 1,
        summary: "x",
        blocking: false,
        // @ts-expect-error deliberate payload smuggling
        secretValue: "nope",
      },
    ];
    expect(isWellFormedOwnershipTransferPreview(smuggled)).toBe(false);
    const negative = sampleOwnershipTransferPreview();
    negative.items = [{ category: "keys", count: -1, summary: "x", blocking: false }];
    expect(isWellFormedOwnershipTransferPreview(negative)).toBe(false);
  });
});
