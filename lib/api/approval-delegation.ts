/**
 * Approval delegation management (#435).
 * =========================================================================
 *
 * Time-bound delegations let an approver hand a scoped subset of their
 * approval capabilities to another member for a fixed window. Two
 * guarantees drive every function here, and both fail closed:
 *
 *   1. **No self-approval.** A delegation can never make the delegator
 *      their own approver: delegator and delegate must differ, and a
 *      delegate who already holds an overlapping standing approval right
 *      raises a separation-of-duty warning instead of silently stacking
 *      authority.
 *   2. **No privilege escalation.** Delegated capabilities must be a
 *      subset of the delegator's *effective* permissions at creation
 *      time. Anything outside that set is rejected, never trimmed
 *      silently, so the recorded delegation always matches what was
 *      asked for.
 *
 * Delegations are also strictly time-bound (start before expiry, at most
 * {@link MAX_DELEGATION_DURATION_MS}), carry an append-only history, and
 * creation is replay-safe: resubmitting the same idempotency key returns
 * the original delegation instead of creating a second one. Revocation
 * is terminal — a revoked or expired delegation can never become active
 * again; a new delegation must be created.
 *
 * This module is the client-side UX/readiness layer plus the forward API
 * contract (`/organizations/{id}/approval-delegations`), following the
 * `apiClient`/`bearer`/`retryRead`/`retryMutation` conventions of the
 * other policy modules. The server remains the only authority.
 */

import { apiClient, bearer, retryMutation, retryRead } from "@/lib/api/client";

export const APPROVAL_DELEGATION_SCHEMA_VERSION = 1;

/** Hard upper bound on a delegation window: 30 days. */
export const MAX_DELEGATION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

export const APPROVAL_CAPABILITIES = [
  "approve-proofs",
  "approve-payouts",
  "approve-role-changes",
  "approve-policy-changes",
  "release-payments",
] as const;

export type ApprovalCapability = (typeof APPROVAL_CAPABILITIES)[number];

export function isApprovalCapability(value: unknown): value is ApprovalCapability {
  return (
    typeof value === "string" &&
    (APPROVAL_CAPABILITIES as readonly string[]).includes(value)
  );
}

/**
 * Capability pairs that must never be exercised by one person on the same
 * item. Holding both sides — directly or through a delegation — is a
 * separation-of-duty warning, surfaced before the delegation is created.
 */
export const SEPARATION_OF_DUTY_PAIRS: ReadonlyArray<
  readonly [ApprovalCapability, ApprovalCapability]
> = [
  ["approve-payouts", "release-payments"],
  ["approve-role-changes", "approve-policy-changes"],
];

export type DelegationStatus = "scheduled" | "active" | "expired" | "revoked";

export type DelegationHistoryEvent = {
  type: "created" | "revoked" | "expired";
  at: string;
  actorId: string;
  note?: string;
};

export type ApprovalDelegation = {
  schemaVersion: number;
  id: string;
  organizationId: string;
  delegatorId: string;
  delegateId: string;
  capabilities: ApprovalCapability[];
  startsAt: string;
  expiresAt: string;
  status: Exclude<DelegationStatus, "scheduled" | "expired">;
  idempotencyKey: string;
  createdAt: string;
  revokedAt?: string;
  revokedById?: string;
  history: DelegationHistoryEvent[];
};

export type DelegationDraft = {
  delegatorId: string;
  delegateId: string;
  capabilities: ApprovalCapability[];
  startsAt: string;
  expiresAt: string;
  idempotencyKey: string;
};

export type DelegationIssue = {
  field: string;
  message: string;
  severity: "error" | "warning";
};

/** Effective status at `now`; stored status only records revocation. */
export function delegationStatusAt(
  delegation: ApprovalDelegation,
  now: Date = new Date(),
): DelegationStatus {
  if (delegation.status === "revoked") return "revoked";
  const t = now.getTime();
  if (t < Date.parse(delegation.startsAt)) return "scheduled";
  if (t >= Date.parse(delegation.expiresAt)) return "expired";
  return "active";
}

/**
 * Separation-of-duty warnings for granting `capabilities` to a delegate
 * who already effectively holds `delegateEffectiveCapabilities`. A
 * warning never blocks creation by itself — it must be shown and
 * acknowledged — but it is never suppressed either.
 */
export function separationOfDutyWarnings(
  capabilities: readonly ApprovalCapability[],
  delegateEffectiveCapabilities: readonly ApprovalCapability[],
): DelegationIssue[] {
  const warnings: DelegationIssue[] = [];
  const held = new Set(delegateEffectiveCapabilities);
  for (const capability of capabilities) {
    if (held.has(capability)) {
      warnings.push({
        field: "capabilities",
        message: `The delegate already holds ${capability}; this delegation adds no authority but stacks accountability.`,
        severity: "warning",
      });
    }
  }
  const combined = new Set([...held, ...capabilities]);
  for (const [a, b] of SEPARATION_OF_DUTY_PAIRS) {
    if (combined.has(a) && combined.has(b) && (capabilities.includes(a) || capabilities.includes(b))) {
      warnings.push({
        field: "capabilities",
        message: `Separation of duty: one person would hold both ${a} and ${b}.`,
        severity: "warning",
      });
    }
  }
  return warnings;
}

/**
 * Validates a draft against the delegator's effective permissions.
 * Errors fail closed; warnings (separation of duty) are returned
 * alongside so the UI can require acknowledgement.
 */
export function validateDelegationDraft(args: {
  draft: DelegationDraft;
  delegatorEffectiveCapabilities: readonly ApprovalCapability[];
  delegateEffectiveCapabilities?: readonly ApprovalCapability[];
  now?: Date;
}): DelegationIssue[] {
  const { draft, delegatorEffectiveCapabilities, now = new Date() } = args;
  const issues: DelegationIssue[] = [];

  if (!draft.delegatorId || !draft.delegateId) {
    issues.push({
      field: "delegateId",
      message: "Both a delegator and a delegate are required.",
      severity: "error",
    });
  } else if (draft.delegatorId === draft.delegateId) {
    issues.push({
      field: "delegateId",
      message: "A delegation cannot enable self-approval: delegate must differ from delegator.",
      severity: "error",
    });
  }

  if (!Array.isArray(draft.capabilities) || draft.capabilities.length === 0) {
    issues.push({
      field: "capabilities",
      message: "Select at least one capability to delegate.",
      severity: "error",
    });
  } else {
    const seen = new Set<string>();
    for (const capability of draft.capabilities) {
      if (!isApprovalCapability(capability)) {
        issues.push({
          field: "capabilities",
          message: `Unknown capability "${String(capability)}".`,
          severity: "error",
        });
        continue;
      }
      if (seen.has(capability)) {
        issues.push({
          field: "capabilities",
          message: `Capability ${capability} is listed more than once.`,
          severity: "error",
        });
      }
      seen.add(capability);
      if (!delegatorEffectiveCapabilities.includes(capability)) {
        issues.push({
          field: "capabilities",
          message: `Cannot delegate ${capability}: it exceeds the delegator's effective permissions.`,
          severity: "error",
        });
      }
    }
  }

  const starts = Date.parse(draft.startsAt);
  const expires = Date.parse(draft.expiresAt);
  if (Number.isNaN(starts) || Number.isNaN(expires)) {
    issues.push({
      field: "expiresAt",
      message: "Delegation start and expiry must be valid timestamps.",
      severity: "error",
    });
  } else {
    if (expires <= starts) {
      issues.push({
        field: "expiresAt",
        message: "Delegation expiry must be after its start.",
        severity: "error",
      });
    }
    if (expires - starts > MAX_DELEGATION_DURATION_MS) {
      issues.push({
        field: "expiresAt",
        message: "Delegations are time-bound to at most 30 days.",
        severity: "error",
      });
    }
    if (expires <= now.getTime()) {
      issues.push({
        field: "expiresAt",
        message: "Delegation expiry is already in the past.",
        severity: "error",
      });
    }
  }

  if (!draft.idempotencyKey) {
    issues.push({
      field: "idempotencyKey",
      message: "An idempotency key is required so retries cannot double-create.",
      severity: "error",
    });
  }

  issues.push(
    ...separationOfDutyWarnings(
      draft.capabilities ?? [],
      args.delegateEffectiveCapabilities ?? [],
    ),
  );
  return issues;
}

export type CreateDelegationOutcome =
  | { ok: true; delegation: ApprovalDelegation; replayed: boolean; warnings: DelegationIssue[] }
  | { ok: false; issues: DelegationIssue[] };

/**
 * Creates a delegation in `existing`, replay-safely: an identical
 * idempotency key returns the original record (`replayed: true`) rather
 * than creating a duplicate, and the same key with different content is
 * a conflict error. Overlapping active delegations for the same
 * delegate and capability are rejected so authority is never ambiguous.
 */
export function createDelegation(args: {
  organizationId: string;
  draft: DelegationDraft;
  delegatorEffectiveCapabilities: readonly ApprovalCapability[];
  delegateEffectiveCapabilities?: readonly ApprovalCapability[];
  existing: readonly ApprovalDelegation[];
  now?: Date;
  idFactory?: () => string;
}): CreateDelegationOutcome {
  const now = args.now ?? new Date();
  const { draft } = args;

  const replay = args.existing.find((d) => d.idempotencyKey === draft.idempotencyKey);
  if (replay) {
    const sameContent =
      replay.delegatorId === draft.delegatorId &&
      replay.delegateId === draft.delegateId &&
      replay.startsAt === draft.startsAt &&
      replay.expiresAt === draft.expiresAt &&
      replay.capabilities.length === draft.capabilities.length &&
      replay.capabilities.every((c) => draft.capabilities.includes(c));
    if (!sameContent) {
      return {
        ok: false,
        issues: [
          {
            field: "idempotencyKey",
            message: "This idempotency key was already used for a different delegation.",
            severity: "error",
          },
        ],
      };
    }
    return { ok: true, delegation: replay, replayed: true, warnings: [] };
  }

  const issues = validateDelegationDraft({
    draft,
    delegatorEffectiveCapabilities: args.delegatorEffectiveCapabilities,
    delegateEffectiveCapabilities: args.delegateEffectiveCapabilities,
    now,
  });
  if (issues.some((issue) => issue.severity === "error")) {
    return { ok: false, issues };
  }

  const overlaps = args.existing.some((other) => {
    if (other.delegateId !== draft.delegateId) return false;
    if (delegationStatusAt(other, now) === "revoked") return false;
    if (delegationStatusAt(other, now) === "expired") return false;
    const shared = other.capabilities.some((c) => draft.capabilities.includes(c));
    if (!shared) return false;
    return (
      Date.parse(draft.startsAt) < Date.parse(other.expiresAt) &&
      Date.parse(other.startsAt) < Date.parse(draft.expiresAt)
    );
  });
  if (overlaps) {
    return {
      ok: false,
      issues: [
        {
          field: "delegateId",
          message:
            "An overlapping delegation already grants this delegate one of these capabilities; revoke it first.",
          severity: "error",
        },
      ],
    };
  }

  const delegation: ApprovalDelegation = {
    schemaVersion: APPROVAL_DELEGATION_SCHEMA_VERSION,
    id: args.idFactory ? args.idFactory() : `delegation-${draft.idempotencyKey}`,
    organizationId: args.organizationId,
    delegatorId: draft.delegatorId,
    delegateId: draft.delegateId,
    capabilities: [...draft.capabilities],
    startsAt: draft.startsAt,
    expiresAt: draft.expiresAt,
    status: "active",
    idempotencyKey: draft.idempotencyKey,
    createdAt: now.toISOString(),
    history: [{ type: "created", at: now.toISOString(), actorId: draft.delegatorId }],
  };
  return {
    ok: true,
    delegation,
    replayed: false,
    warnings: issues.filter((issue) => issue.severity === "warning"),
  };
}

export type RevokeDelegationOutcome =
  | { ok: true; delegation: ApprovalDelegation }
  | { ok: false; message: string };

/**
 * Revokes a delegation. Only the delegator or an organization admin may
 * revoke; revoking an already-revoked delegation is a deterministic
 * no-op error, and an expired one stays expired (history is append-only).
 */
export function revokeDelegation(args: {
  delegation: ApprovalDelegation;
  actorId: string;
  actorIsAdmin?: boolean;
  now?: Date;
}): RevokeDelegationOutcome {
  const now = args.now ?? new Date();
  const { delegation } = args;
  if (args.actorId !== delegation.delegatorId && !args.actorIsAdmin) {
    return {
      ok: false,
      message: "Only the delegator or an organization admin can revoke this delegation.",
    };
  }
  const status = delegationStatusAt(delegation, now);
  if (status === "revoked") {
    return { ok: false, message: "This delegation is already revoked." };
  }
  if (status === "expired") {
    return { ok: false, message: "This delegation has already expired." };
  }
  return {
    ok: true,
    delegation: {
      ...delegation,
      status: "revoked",
      revokedAt: now.toISOString(),
      revokedById: args.actorId,
      history: [
        ...delegation.history,
        { type: "revoked", at: now.toISOString(), actorId: args.actorId },
      ],
    },
  };
}

/** Capabilities a delegate may exercise at `now` through delegations. */
export function delegatedCapabilitiesAt(
  delegations: readonly ApprovalDelegation[],
  delegateId: string,
  now: Date = new Date(),
): ApprovalCapability[] {
  const granted = new Set<ApprovalCapability>();
  for (const delegation of delegations) {
    if (delegation.delegateId !== delegateId) continue;
    if (delegationStatusAt(delegation, now) !== "active") continue;
    for (const capability of delegation.capabilities) granted.add(capability);
  }
  return APPROVAL_CAPABILITIES.filter((capability) => granted.has(capability));
}

export function isWellFormedApprovalDelegation(
  value: unknown,
): value is ApprovalDelegation {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<ApprovalDelegation>;
  if (candidate.schemaVersion !== APPROVAL_DELEGATION_SCHEMA_VERSION) return false;
  if (typeof candidate.id !== "string" || typeof candidate.organizationId !== "string") {
    return false;
  }
  if (typeof candidate.delegatorId !== "string" || typeof candidate.delegateId !== "string") {
    return false;
  }
  if (candidate.delegatorId === candidate.delegateId) return false;
  if (!Array.isArray(candidate.capabilities)) return false;
  if (!candidate.capabilities.every(isApprovalCapability)) return false;
  if (typeof candidate.startsAt !== "string" || Number.isNaN(Date.parse(candidate.startsAt))) {
    return false;
  }
  if (typeof candidate.expiresAt !== "string" || Number.isNaN(Date.parse(candidate.expiresAt))) {
    return false;
  }
  if (!["active", "revoked"].includes(candidate.status as string)) return false;
  if (typeof candidate.idempotencyKey !== "string") return false;
  if (!Array.isArray(candidate.history)) return false;
  return true;
}

function delegationsPath(organizationId: string): string {
  return `/organizations/${encodeURIComponent(organizationId)}/approval-delegations`;
}

export async function fetchApprovalDelegations(
  token: string,
  organizationId: string,
  signal: AbortSignal,
): Promise<ApprovalDelegation[]> {
  return retryRead(async (innerSignal) => {
    const response = await apiClient<unknown>({
      path: delegationsPath(organizationId),
      method: "GET",
      headers: bearer(token),
      signal: innerSignal,
    });
    if (!Array.isArray(response)) {
      throw new Error("The approval delegations response was malformed.");
    }
    return response.filter(isWellFormedApprovalDelegation);
  }, signal);
}

export async function createApprovalDelegation(
  token: string,
  organizationId: string,
  draft: DelegationDraft,
  signal: AbortSignal,
): Promise<ApprovalDelegation> {
  return retryMutation(async (innerSignal) => {
    const created = await apiClient<unknown>({
      path: delegationsPath(organizationId),
      method: "POST",
      headers: { ...bearer(token), "Idempotency-Key": draft.idempotencyKey },
      body: JSON.stringify(draft),
      signal: innerSignal,
    });
    if (!isWellFormedApprovalDelegation(created)) {
      throw new Error("The approval delegation response was malformed after creation.");
    }
    return created;
  }, signal);
}

export async function revokeApprovalDelegation(
  token: string,
  organizationId: string,
  delegationId: string,
  signal: AbortSignal,
): Promise<ApprovalDelegation> {
  return retryMutation(async (innerSignal) => {
    const revoked = await apiClient<unknown>({
      path: `${delegationsPath(organizationId)}/${encodeURIComponent(delegationId)}/revoke`,
      method: "POST",
      headers: bearer(token),
      signal: innerSignal,
    });
    if (!isWellFormedApprovalDelegation(revoked)) {
      throw new Error("The approval delegation response was malformed after revocation.");
    }
    return revoked;
  }, signal);
}

export const DELEGATION_MANAGEMENT_ROLES = ["OWNER", "ADMIN"] as const;

export type DelegationViewerRole = "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";

/** UX gating only; the server remains the authority. */
export function canManageApprovalDelegations(
  role: DelegationViewerRole | null | undefined,
): boolean {
  return (
    role !== null &&
    role !== undefined &&
    (DELEGATION_MANAGEMENT_ROLES as readonly string[]).includes(role)
  );
}

/** Synthetic fixture for local development and tests only. */
export function sampleApprovalDelegation(
  overrides: Partial<ApprovalDelegation> = {},
): ApprovalDelegation {
  return {
    schemaVersion: APPROVAL_DELEGATION_SCHEMA_VERSION,
    id: "delegation-sample-1",
    organizationId: "org-1",
    delegatorId: "member-owner",
    delegateId: "member-delegate",
    capabilities: ["approve-proofs"],
    startsAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2026-01-15T00:00:00.000Z",
    status: "active",
    idempotencyKey: "sample-key-1",
    createdAt: "2026-01-01T00:00:00.000Z",
    history: [{ type: "created", at: "2026-01-01T00:00:00.000Z", actorId: "member-owner" }],
    ...overrides,
  };
}
