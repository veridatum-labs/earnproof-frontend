/**
 * Synthetic security incident response fixtures. No real evidence, wallet
 * material, secrets, or customer data is used; forbidden-field builders exist
 * only to prove such values are withheld.
 */

import {
  parseSecurityIncidentReport,
  type FetchedSecurityIncidentReport,
} from "@/lib/api/security-incidents";

export const INCIDENT_TOKEN = "synthetic-incident-token";
export const INCIDENT_ADMIN = {
  id: "user-incident-admin",
  walletAddress: "GSYNTHETICINCIDENTADMIN000000000000000000000000000000",
  walletHash: "hash-incident-admin",
  role: "ADMIN" as const,
};
export const INCIDENT_ISSUER = {
  ...INCIDENT_ADMIN,
  id: "user-incident-issuer",
  role: "ISSUER" as const,
};
export const INCIDENT_WORKER = {
  ...INCIDENT_ADMIN,
  id: "user-incident-worker",
  role: "WORKER" as const,
};

export const INCIDENT_NOW = Date.parse("2026-03-10T12:00:00.000Z");
export const INCIDENT_NOW_ISO = "2026-03-10T12:00:00.000Z";

export function wireEvidence(overrides: Record<string, unknown> = {}) {
  return {
    id: "ev_audit_001",
    kind: "log",
    sensitivity: "public",
    label: "Gateway audit excerpt",
    reference: "audit-ref-001",
    collectedAt: "2026-03-10T10:05:00.000Z",
    ...overrides,
  };
}

export function wireIncident(overrides: Record<string, unknown> = {}) {
  return {
    id: "inc_2026_001",
    title: "Synthetic API key exposure",
    severity: "SEV1",
    status: "investigating",
    version: 4,
    ownerId: "user-incident-commander",
    ownerLabel: "Incident commander",
    teamLabel: "Security operations",
    openedAt: "2026-03-10T10:00:00.000Z",
    updatedAt: "2026-03-10T11:58:00.000Z",
    timeline: [
      {
        id: "evt_reported",
        at: "2026-03-10T10:00:00.000Z",
        actor: "Monitoring",
        kind: "reported",
        summary: "Alert opened from synthetic telemetry.",
        referenceId: null,
      },
      {
        id: "evt_triaged",
        at: "2026-03-10T10:15:00.000Z",
        actor: "Responder",
        kind: "triaged",
        summary: "Triage started and severity set to SEV1.",
        referenceId: null,
      },
    ],
    containmentActions: [
      {
        id: "act_rotate_key",
        label: "Rotate exposed synthetic API key",
        status: "applied",
        updatedAt: "2026-03-10T10:30:00.000Z",
      },
      {
        id: "act_block_range",
        label: "Block suspicious session range",
        status: "pending",
        updatedAt: "2026-03-10T10:45:00.000Z",
      },
    ],
    evidence: [
      wireEvidence(),
      wireEvidence({
        id: "ev_session_002",
        kind: "identity",
        sensitivity: "internal",
        label: "Synthetic session metadata",
        reference: "session-ref-002",
        collectedAt: "2026-03-10T10:20:00.000Z",
      }),
      wireEvidence({
        id: "ev_restricted_003",
        kind: "log",
        sensitivity: "restricted",
        label: "Restricted responder notes",
        reference: "restricted-ref-003",
        collectedAt: "2026-03-10T10:35:00.000Z",
      }),
    ],
    communication: {
      status: "drafted",
      updatedAt: "2026-03-10T11:30:00.000Z",
      reference: "comm-ref-004",
    },
    closureReview: {
      state: "in-review",
      reviewerLabel: "Security reviewer",
      reviewedAt: null,
    },
    authorizedActions: ["contain"],
    ...overrides,
  };
}

export function wireReport(incidents: unknown[] = [wireIncident()], overrides: Record<string, unknown> = {}) {
  return {
    incidents,
    nextCursor: null,
    ...overrides,
  };
}

export function fetchedReport(
  role: "ADMIN" | "ISSUER" = "ADMIN",
  overrides: Partial<FetchedSecurityIncidentReport> = {},
): FetchedSecurityIncidentReport {
  const parsed = parseSecurityIncidentReport(
    wireReport(),
    "0123456789abcdef0123456789abcdef",
    role,
  );
  return { ...parsed, ...overrides };
}

/** A contained version 5 snapshot returned by a synthetic transition. */
export function wireContainedIncident(overrides: Record<string, unknown> = {}) {
  return wireIncident({
    status: "contained",
    version: 5,
    updatedAt: "2026-03-10T12:01:00.000Z",
    authorizedActions: ["monitor"],
    ...overrides,
  });
}

/** Each entry is a field the evidence contract forbids, with a synthetic value. */
export const FORBIDDEN_EVIDENCE_FIELDS: Record<string, unknown> = {
  content: "raw synthetic log line",
  raw: "raw synthetic payload",
  payload: { secret: "synthetic" },
  token: "synthetic-token-value",
  authorization: "Bearer synthetic",
  walletAddress: "GSYNTHETICWALLETADDRESS",
  privateKey: "synthetic-private-key",
  signedXdr: "AAAA-synthetic-signed-xdr",
  ipAddress: "203.0.113.9",
  userAgent: "Mozilla/5.0",
  url: "https://evidence.invalid/private",
  notes: "synthetic responder note",
};
