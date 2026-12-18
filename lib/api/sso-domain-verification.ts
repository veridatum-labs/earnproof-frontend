/**
 * SSO domain verification workspace (#437).
 * =========================================================================
 *
 * Organizations prove control of an email domain before SSO can be
 * enforced for it, by publishing a DNS TXT challenge. Three guarantees
 * drive every function here, and all fail closed:
 *
 *   1. **Tenant-bound challenges.** A challenge belongs to exactly one
 *      organization. Evidence presented for another tenant's challenge —
 *      or a domain another tenant has already verified — is a takeover
 *      conflict and can never verify.
 *   2. **Fresh evidence only.** DNS evidence older than
 *      {@link DNS_EVIDENCE_MAX_AGE_MS}, evidence observed before the
 *      challenge was created, or evidence for an expired challenge can
 *      never verify a domain. Stale DNS answers are treated as no
 *      answer.
 *   3. **Release is explicit.** A verified domain stays bound to its
 *      tenant until an admin releases it; release is recorded in
 *      history and only then may another tenant challenge the domain.
 *
 * This module is the client-side UX/readiness layer plus the forward
 * API contract (`/organizations/{id}/sso-domains`), following the
 * `apiClient`/`bearer`/`retryRead`/`retryMutation` conventions of the
 * other policy modules. The server performs the actual DNS lookup and
 * remains the only authority.
 */

import { apiClient, bearer, retryMutation, retryRead } from "@/lib/api/client";

export const SSO_DOMAIN_SCHEMA_VERSION = 1;

/** A DNS challenge stays answerable for 7 days. */
export const CHALLENGE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** DNS evidence must have been observed within the last 15 minutes. */
export const DNS_EVIDENCE_MAX_AGE_MS = 15 * 60 * 1000;

export const CHALLENGE_TXT_PREFIX = "_earnproof-sso";

const DOMAIN_PATTERN =
  /^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/;

/** Normalizes user input to a bare lowercase domain, or null if invalid. */
export function normalizeDomain(input: string): string | null {
  if (typeof input !== "string") return null;
  let value = input.trim().toLowerCase();
  value = value.replace(/^https?:\/\//, "");
  value = value.split("/")[0] ?? "";
  value = value.split("@").pop() ?? "";
  value = value.replace(/\.$/, "");
  if (!DOMAIN_PATTERN.test(value)) return null;
  const labels = value.split(".");
  const tld = labels[labels.length - 1] ?? "";
  if (!/^[a-z]{2,}$/.test(tld)) return null;
  return value;
}

export type DomainChallengeStatus =
  | "pending"
  | "verified"
  | "expired"
  | "conflict"
  | "released";

export type DnsEvidence = {
  /** TXT record name that was queried. */
  recordName: string;
  /** Whether the expected challenge value was present. */
  valueMatches: boolean;
  observedAt: string;
  /** Organization the evidence was collected for. */
  organizationId: string;
};

export type DomainHistoryEvent = {
  type: "challenge-created" | "verified" | "released" | "conflict";
  at: string;
  actorId: string;
  note?: string;
};

export type SsoDomainChallenge = {
  schemaVersion: number;
  id: string;
  organizationId: string;
  domain: string;
  txtRecordName: string;
  /** Public challenge token to publish; not a secret. */
  txtRecordValue: string;
  createdAt: string;
  expiresAt: string;
  status: Exclude<DomainChallengeStatus, "expired">;
  verifiedAt?: string;
  releasedAt?: string;
  lastEvidence?: DnsEvidence;
  history: DomainHistoryEvent[];
};

export type DomainIssue = {
  field: string;
  message: string;
  severity: "error" | "warning";
};

export function challengeStatusAt(
  challenge: SsoDomainChallenge,
  now: Date = new Date(),
): DomainChallengeStatus {
  if (challenge.status === "pending" && now.getTime() >= Date.parse(challenge.expiresAt)) {
    return "expired";
  }
  return challenge.status;
}

/**
 * Creates a challenge for `domain` in `organizationId`, failing closed
 * on takeover conflicts: a domain verified (and not released) by
 * another tenant, or already pending verification by another tenant,
 * cannot be challenged here.
 */
export function createDomainChallenge(args: {
  organizationId: string;
  domainInput: string;
  actorId: string;
  existing: readonly SsoDomainChallenge[];
  now?: Date;
  tokenFactory?: () => string;
  idFactory?: () => string;
}): { ok: true; challenge: SsoDomainChallenge } | { ok: false; issues: DomainIssue[] } {
  const now = args.now ?? new Date();
  const domain = normalizeDomain(args.domainInput);
  if (!domain) {
    return {
      ok: false,
      issues: [
        {
          field: "domain",
          message: "Enter a valid domain, for example example.com.",
          severity: "error",
        },
      ],
    };
  }

  for (const other of args.existing) {
    if (other.domain !== domain) continue;
    const status = challengeStatusAt(other, now);
    if (status === "released" || status === "expired") continue;
    if (other.organizationId !== args.organizationId) {
      return {
        ok: false,
        issues: [
          {
            field: "domain",
            message:
              status === "verified"
                ? "This domain is already verified by another organization. It must be released there before it can be claimed."
                : "This domain already has a pending verification by another organization.",
            severity: "error",
          },
        ],
      };
    }
    return {
      ok: false,
      issues: [
        {
          field: "domain",
          message:
            status === "verified"
              ? "This domain is already verified for your organization."
              : "A verification challenge for this domain is already pending.",
          severity: "error",
        },
      ],
    };
  }

  const token = args.tokenFactory
    ? args.tokenFactory()
    : `earnproof-sso-verification=${args.organizationId}-${now.getTime()}`;
  const challenge: SsoDomainChallenge = {
    schemaVersion: SSO_DOMAIN_SCHEMA_VERSION,
    id: args.idFactory ? args.idFactory() : `domain-${domain}-${now.getTime()}`,
    organizationId: args.organizationId,
    domain,
    txtRecordName: `${CHALLENGE_TXT_PREFIX}.${domain}`,
    txtRecordValue: token,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + CHALLENGE_TTL_MS).toISOString(),
    status: "pending",
    history: [
      { type: "challenge-created", at: now.toISOString(), actorId: args.actorId },
    ],
  };
  return { ok: true, challenge };
}

export type VerifyDomainOutcome =
  | { ok: true; challenge: SsoDomainChallenge }
  | { ok: false; message: string; challenge: SsoDomainChallenge };

/**
 * Applies DNS evidence to a challenge. Every guard fails closed:
 * wrong tenant, wrong record name, non-matching value, stale or
 * future-dated evidence, evidence predating the challenge, and expired
 * challenges all leave the domain unverified, with the evidence still
 * recorded for inspection.
 */
export function applyDnsEvidence(args: {
  challenge: SsoDomainChallenge;
  evidence: DnsEvidence;
  actorId: string;
  now?: Date;
}): VerifyDomainOutcome {
  const now = args.now ?? new Date();
  const { challenge, evidence } = args;
  const recorded: SsoDomainChallenge = { ...challenge, lastEvidence: evidence };

  const fail = (message: string): VerifyDomainOutcome => ({
    ok: false,
    message,
    challenge: recorded,
  });

  if (challengeStatusAt(challenge, now) === "verified") {
    return fail("This domain is already verified.");
  }
  if (challengeStatusAt(challenge, now) === "released") {
    return fail("This domain was released; create a new challenge to verify it again.");
  }
  if (challengeStatusAt(challenge, now) === "conflict") {
    return fail("This domain is in an ownership conflict and cannot be verified.");
  }
  if (challengeStatusAt(challenge, now) === "expired") {
    return fail("This challenge has expired. Create a new challenge and publish its record.");
  }
  if (evidence.organizationId !== challenge.organizationId) {
    return fail("DNS evidence was collected for a different organization and cannot verify this domain.");
  }
  if (evidence.recordName !== challenge.txtRecordName) {
    return fail(`DNS evidence is for ${evidence.recordName}, not ${challenge.txtRecordName}.`);
  }
  const observed = Date.parse(evidence.observedAt);
  if (Number.isNaN(observed)) {
    return fail("DNS evidence has no valid observation time.");
  }
  if (observed > now.getTime()) {
    return fail("DNS evidence is dated in the future and cannot be trusted.");
  }
  if (observed < Date.parse(challenge.createdAt)) {
    return fail("DNS evidence predates this challenge; re-check DNS now that the record is published.");
  }
  if (now.getTime() - observed > DNS_EVIDENCE_MAX_AGE_MS) {
    return fail("DNS evidence is stale. Re-check DNS and try again with fresh evidence.");
  }
  if (!evidence.valueMatches) {
    return fail(
      `The TXT record at ${challenge.txtRecordName} does not contain the expected challenge value yet. DNS changes can take time to propagate.`,
    );
  }

  return {
    ok: true,
    challenge: {
      ...recorded,
      status: "verified",
      verifiedAt: now.toISOString(),
      history: [
        ...challenge.history,
        { type: "verified", at: now.toISOString(), actorId: args.actorId },
      ],
    },
  };
}

/**
 * Marks a challenge as conflicted when another tenant proves ownership
 * first. Conflict is terminal for this challenge: it can never verify,
 * even with otherwise-valid evidence.
 */
export function markDomainConflict(args: {
  challenge: SsoDomainChallenge;
  actorId: string;
  now?: Date;
}): SsoDomainChallenge {
  const now = args.now ?? new Date();
  if (args.challenge.status === "verified" || args.challenge.status === "released") {
    return args.challenge;
  }
  return {
    ...args.challenge,
    status: "conflict",
    history: [
      ...args.challenge.history,
      { type: "conflict", at: now.toISOString(), actorId: args.actorId },
    ],
  };
}

export type ReleaseDomainOutcome =
  | { ok: true; challenge: SsoDomainChallenge }
  | { ok: false; message: string };

/**
 * Releases a verified domain so another tenant may claim it. Only an
 * admin of the owning organization may release; releasing anything
 * other than a verified domain is a deterministic error.
 */
export function releaseVerifiedDomain(args: {
  challenge: SsoDomainChallenge;
  actorId: string;
  actorIsAdmin: boolean;
  now?: Date;
}): ReleaseDomainOutcome {
  const now = args.now ?? new Date();
  if (!args.actorIsAdmin) {
    return {
      ok: false,
      message: "Only an organization admin can release a verified domain.",
    };
  }
  if (challengeStatusAt(args.challenge, now) !== "verified") {
    return { ok: false, message: "Only a verified domain can be released." };
  }
  return {
    ok: true,
    challenge: {
      ...args.challenge,
      status: "released",
      releasedAt: now.toISOString(),
      history: [
        ...args.challenge.history,
        { type: "released", at: now.toISOString(), actorId: args.actorId },
      ],
    },
  };
}

export function isWellFormedSsoDomainChallenge(
  value: unknown,
): value is SsoDomainChallenge {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<SsoDomainChallenge>;
  if (candidate.schemaVersion !== SSO_DOMAIN_SCHEMA_VERSION) return false;
  if (typeof candidate.id !== "string" || typeof candidate.organizationId !== "string") {
    return false;
  }
  if (typeof candidate.domain !== "string" || normalizeDomain(candidate.domain) !== candidate.domain) {
    return false;
  }
  if (typeof candidate.txtRecordName !== "string" || typeof candidate.txtRecordValue !== "string") {
    return false;
  }
  if (typeof candidate.createdAt !== "string" || Number.isNaN(Date.parse(candidate.createdAt))) {
    return false;
  }
  if (typeof candidate.expiresAt !== "string" || Number.isNaN(Date.parse(candidate.expiresAt))) {
    return false;
  }
  if (!["pending", "verified", "conflict", "released"].includes(candidate.status as string)) {
    return false;
  }
  if (!Array.isArray(candidate.history)) return false;
  return true;
}

function ssoDomainsPath(organizationId: string): string {
  return `/organizations/${encodeURIComponent(organizationId)}/sso-domains`;
}

export async function fetchSsoDomainChallenges(
  token: string,
  organizationId: string,
  signal: AbortSignal,
): Promise<SsoDomainChallenge[]> {
  return retryRead(async (innerSignal) => {
    const response = await apiClient<unknown>({
      path: ssoDomainsPath(organizationId),
      method: "GET",
      headers: bearer(token),
      signal: innerSignal,
    });
    if (!Array.isArray(response)) {
      throw new Error("The SSO domains response was malformed.");
    }
    return response.filter(isWellFormedSsoDomainChallenge);
  }, signal);
}

export async function createSsoDomainChallenge(
  token: string,
  organizationId: string,
  domain: string,
  signal: AbortSignal,
): Promise<SsoDomainChallenge> {
  return retryMutation(async (innerSignal) => {
    const created = await apiClient<unknown>({
      path: ssoDomainsPath(organizationId),
      method: "POST",
      headers: bearer(token),
      body: JSON.stringify({ domain }),
      signal: innerSignal,
    });
    if (!isWellFormedSsoDomainChallenge(created)) {
      throw new Error("The SSO domain challenge response was malformed after creation.");
    }
    return created;
  }, signal);
}

/** Asks the server to collect fresh DNS evidence and apply it. */
export async function verifySsoDomainChallenge(
  token: string,
  organizationId: string,
  challengeId: string,
  signal: AbortSignal,
): Promise<SsoDomainChallenge> {
  return retryMutation(async (innerSignal) => {
    const verified = await apiClient<unknown>({
      path: `${ssoDomainsPath(organizationId)}/${encodeURIComponent(challengeId)}/verify`,
      method: "POST",
      headers: bearer(token),
      signal: innerSignal,
    });
    if (!isWellFormedSsoDomainChallenge(verified)) {
      throw new Error("The SSO domain verification response was malformed.");
    }
    return verified;
  }, signal);
}

export async function releaseSsoDomain(
  token: string,
  organizationId: string,
  challengeId: string,
  signal: AbortSignal,
): Promise<SsoDomainChallenge> {
  return retryMutation(async (innerSignal) => {
    const released = await apiClient<unknown>({
      path: `${ssoDomainsPath(organizationId)}/${encodeURIComponent(challengeId)}/release`,
      method: "POST",
      headers: bearer(token),
      signal: innerSignal,
    });
    if (!isWellFormedSsoDomainChallenge(released)) {
      throw new Error("The SSO domain release response was malformed.");
    }
    return released;
  }, signal);
}

export const SSO_DOMAIN_MANAGEMENT_ROLES = ["OWNER", "ADMIN"] as const;

export type SsoDomainViewerRole = "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";

/** UX gating only; the server remains the authority. */
export function canManageSsoDomains(
  role: SsoDomainViewerRole | null | undefined,
): boolean {
  return (
    role !== null &&
    role !== undefined &&
    (SSO_DOMAIN_MANAGEMENT_ROLES as readonly string[]).includes(role)
  );
}

/** Synthetic fixture for local development and tests only. */
export function sampleSsoDomainChallenge(
  overrides: Partial<SsoDomainChallenge> = {},
): SsoDomainChallenge {
  return {
    schemaVersion: SSO_DOMAIN_SCHEMA_VERSION,
    id: "domain-sample-1",
    organizationId: "org-1",
    domain: "example.com",
    txtRecordName: "_earnproof-sso.example.com",
    txtRecordValue: "earnproof-sso-verification=sample",
    createdAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2026-01-08T00:00:00.000Z",
    status: "pending",
    history: [
      { type: "challenge-created", at: "2026-01-01T00:00:00.000Z", actorId: "member-owner" },
    ],
    ...overrides,
  };
}
