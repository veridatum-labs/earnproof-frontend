import {
  DNS_EVIDENCE_MAX_AGE_MS,
  applyDnsEvidence,
  challengeStatusAt,
  createDomainChallenge,
  isWellFormedSsoDomainChallenge,
  markDomainConflict,
  normalizeDomain,
  releaseVerifiedDomain,
  sampleSsoDomainChallenge,
  type DnsEvidence,
} from "@/lib/api/sso-domain-verification";

const NOW = new Date("2026-01-02T00:00:00.000Z");

function evidence(overrides: Partial<DnsEvidence> = {}): DnsEvidence {
  return {
    recordName: "_earnproof-sso.example.com",
    valueMatches: true,
    observedAt: "2026-01-02T00:00:00.000Z",
    organizationId: "org-1",
    ...overrides,
  };
}

describe("normalizeDomain", () => {
  it("normalizes URLs, mailboxes, case, and trailing dots", () => {
    expect(normalizeDomain("HTTPS://Example.COM/path")).toBe("example.com");
    expect(normalizeDomain("user@Example.com.")).toBe("example.com");
    expect(normalizeDomain(" sub.example.co.uk ")).toBe("sub.example.co.uk");
  });

  it("rejects invalid domains", () => {
    for (const bad of ["", "localhost", "-bad.com", "bad-.com", "exa mple.com", "example.123", "example..com"]) {
      expect(normalizeDomain(bad)).toBeNull();
    }
  });
});

describe("createDomainChallenge", () => {
  it("creates a tenant-bound challenge with a 7 day expiry", () => {
    const outcome = createDomainChallenge({
      organizationId: "org-1",
      domainInput: "Example.com",
      actorId: "member-owner",
      existing: [],
      now: NOW,
      tokenFactory: () => "token-1",
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.challenge.txtRecordName).toBe("_earnproof-sso.example.com");
    expect(outcome.challenge.expiresAt).toBe("2026-01-09T00:00:00.000Z");
  });

  it("fails closed on takeover conflicts with another tenant", () => {
    const verifiedElsewhere = sampleSsoDomainChallenge({
      organizationId: "org-2",
      status: "verified",
      verifiedAt: "2026-01-01T12:00:00.000Z",
    });
    const outcome = createDomainChallenge({
      organizationId: "org-1",
      domainInput: "example.com",
      actorId: "member-owner",
      existing: [verifiedElsewhere],
      now: NOW,
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.issues[0]?.message).toContain("already verified by another organization");
  });

  it("allows claiming a released or expired domain, rejects duplicates", () => {
    const released = sampleSsoDomainChallenge({ organizationId: "org-2", status: "released" });
    expect(
      createDomainChallenge({
        organizationId: "org-1",
        domainInput: "example.com",
        actorId: "a",
        existing: [released],
        now: NOW,
      }).ok,
    ).toBe(true);

    const pending = sampleSsoDomainChallenge();
    expect(
      createDomainChallenge({
        organizationId: "org-1",
        domainInput: "example.com",
        actorId: "a",
        existing: [pending],
        now: NOW,
      }).ok,
    ).toBe(false);
  });
});

describe("applyDnsEvidence", () => {
  it("verifies with fresh, matching, tenant-bound evidence", () => {
    const outcome = applyDnsEvidence({
      challenge: sampleSsoDomainChallenge(),
      evidence: evidence(),
      actorId: "member-owner",
      now: NOW,
    });
    expect(outcome.ok).toBe(true);
    expect(outcome.challenge.status).toBe("verified");
    expect(outcome.challenge.history).toHaveLength(2);
  });

  it("rejects stale evidence at the exact boundary", () => {
    const atBoundary = new Date(NOW.getTime() - DNS_EVIDENCE_MAX_AGE_MS).toISOString();
    const justStale = new Date(NOW.getTime() - DNS_EVIDENCE_MAX_AGE_MS - 1).toISOString();
    expect(
      applyDnsEvidence({
        challenge: sampleSsoDomainChallenge(),
        evidence: evidence({ observedAt: atBoundary }),
        actorId: "a",
        now: NOW,
      }).ok,
    ).toBe(true);
    const stale = applyDnsEvidence({
      challenge: sampleSsoDomainChallenge(),
      evidence: evidence({ observedAt: justStale }),
      actorId: "a",
      now: NOW,
    });
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(stale.message).toContain("stale");
  });

  it("rejects wrong-tenant, predating, future, and non-matching evidence", () => {
    const challenge = sampleSsoDomainChallenge();
    const cases: Array<Partial<DnsEvidence>> = [
      { organizationId: "org-2" },
      { observedAt: "2025-12-31T23:59:59.000Z" },
      { observedAt: "2026-01-02T00:00:01.000Z" },
      { valueMatches: false },
      { recordName: "_earnproof-sso.other.com" },
    ];
    for (const overrides of cases) {
      const outcome = applyDnsEvidence({
        challenge,
        evidence: evidence(overrides),
        actorId: "a",
        now: NOW,
      });
      expect(outcome.ok).toBe(false);
      expect(outcome.challenge.status).toBe("pending");
      expect(outcome.challenge.lastEvidence).toBeDefined();
    }
  });

  it("expired and conflicted challenges can never verify", () => {
    const expired = applyDnsEvidence({
      challenge: sampleSsoDomainChallenge(),
      evidence: evidence({ observedAt: "2026-01-08T00:00:00.000Z" }),
      actorId: "a",
      now: new Date("2026-01-08T00:00:00.000Z"),
    });
    expect(expired.ok).toBe(false);

    const conflicted = markDomainConflict({
      challenge: sampleSsoDomainChallenge(),
      actorId: "system",
      now: NOW,
    });
    expect(challengeStatusAt(conflicted, NOW)).toBe("conflict");
    expect(
      applyDnsEvidence({
        challenge: conflicted,
        evidence: evidence(),
        actorId: "a",
        now: NOW,
      }).ok,
    ).toBe(false);
  });
});

describe("releaseVerifiedDomain", () => {
  it("only admins can release, and only verified domains", () => {
    const verified = sampleSsoDomainChallenge({ status: "verified" });
    expect(
      releaseVerifiedDomain({ challenge: verified, actorId: "a", actorIsAdmin: false, now: NOW })
        .ok,
    ).toBe(false);
    const released = releaseVerifiedDomain({
      challenge: verified,
      actorId: "a",
      actorIsAdmin: true,
      now: NOW,
    });
    expect(released.ok).toBe(true);
    if (released.ok) {
      expect(released.challenge.status).toBe("released");
      expect(released.challenge.history.at(-1)?.type).toBe("released");
    }
    expect(
      releaseVerifiedDomain({
        challenge: sampleSsoDomainChallenge(),
        actorId: "a",
        actorIsAdmin: true,
        now: NOW,
      }).ok,
    ).toBe(false);
  });

  it("shape guard validates domain normalization", () => {
    expect(isWellFormedSsoDomainChallenge(sampleSsoDomainChallenge())).toBe(true);
    expect(
      isWellFormedSsoDomainChallenge(sampleSsoDomainChallenge({ domain: "EXAMPLE.com" })),
    ).toBe(false);
  });
});
