/**
 * Credential renewal eligibility evaluation.
 *
 * Eligibility is only ever derived from a server-confirmed snapshot.
 * Local or inferred state can explain why renewal is blocked, but it can
 * never present a credential as renewable: expired or revoked credentials
 * are never renewable, stale confirmations fail closed, and a confirmation
 * issued for a different credential or actor cannot be replayed.
 */

export type CredentialStatus = "active" | "expired" | "revoked" | "suspended";
export type IssuerStatus = "active" | "suspended" | "revoked" | "unknown";
export type RenewalActorRole = "owner" | "organization-admin" | "viewer";

export type RenewalEligibilitySnapshot = {
  credentialId: string;
  credentialStatus: CredentialStatus;
  issuerId: string;
  issuerStatus: IssuerStatus;
  /** Proof lineage identifiers, oldest first. Empty means lineage unknown. */
  proofLineage: string[];
  policyVersion: string;
  /** Policy version the actor has acknowledged, if any. */
  acknowledgedPolicyVersion: string | null;
  renewalWindowOpensAt: string;
  renewalWindowClosesAt: string;
  requiredEvidence: string[];
  submittedEvidence: string[];
  actorId: string;
  actorRole: RenewalActorRole;
  /** Server confirmation binding this snapshot to one credential and actor. */
  confirmation: {
    confirmationId: string;
    credentialId: string;
    actorId: string;
    confirmedAt: string;
  } | null;
};

export type RenewalBlockerCode =
  | "not-server-confirmed"
  | "confirmation-mismatch"
  | "confirmation-stale"
  | "credential-expired"
  | "credential-revoked"
  | "credential-suspended"
  | "issuer-not-active"
  | "lineage-unknown"
  | "policy-not-acknowledged"
  | "window-not-open"
  | "window-closed"
  | "evidence-missing"
  | "not-authorized"
  | "invalid-snapshot";

export type RenewalBlocker = { code: RenewalBlockerCode; message: string };

export type RenewalEligibility = {
  eligible: boolean;
  blockers: RenewalBlocker[];
  missingEvidence: string[];
  windowState: "before" | "open" | "after" | "invalid";
  evaluatedAt: string;
};

/** Confirmations older than this are stale and fail closed. */
export const MAX_CONFIRMATION_AGE_MS = 15 * 60 * 1000;

const MESSAGES: Record<RenewalBlockerCode, string> = {
  "not-server-confirmed":
    "Renewal eligibility has not been confirmed by the server yet.",
  "confirmation-mismatch":
    "The server confirmation does not match this credential and actor.",
  "confirmation-stale":
    "The server confirmation is stale. Refresh eligibility before renewing.",
  "credential-expired": "Expired credentials cannot be renewed.",
  "credential-revoked": "Revoked credentials cannot be renewed.",
  "credential-suspended": "Suspended credentials cannot be renewed.",
  "issuer-not-active": "The issuer is not active, so renewal is blocked.",
  "lineage-unknown": "Proof lineage is unknown, so renewal is blocked.",
  "policy-not-acknowledged":
    "The current renewal policy has not been acknowledged.",
  "window-not-open": "The renewal window has not opened yet.",
  "window-closed": "The renewal window has closed.",
  "evidence-missing": "Required renewal evidence is missing.",
  "not-authorized": "Your role cannot renew this credential.",
  "invalid-snapshot": "Eligibility data is invalid and cannot be trusted.",
};

function blocker(code: RenewalBlockerCode): RenewalBlocker {
  return { code, message: MESSAGES[code] };
}

function parseTime(value: string): number | null {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Evaluate renewal eligibility deterministically at `now`.
 * Window boundaries are inclusive: exactly at open or close is inside.
 * A confirmation exactly MAX_CONFIRMATION_AGE_MS old is still fresh;
 * one millisecond older is stale. Future confirmations are invalid.
 */
export function evaluateRenewalEligibility(
  snapshot: RenewalEligibilitySnapshot,
  now: Date,
): RenewalEligibility {
  const blockers: RenewalBlocker[] = [];
  const nowMs = now.getTime();
  const opensMs = parseTime(snapshot.renewalWindowOpensAt);
  const closesMs = parseTime(snapshot.renewalWindowClosesAt);

  let windowState: RenewalEligibility["windowState"] = "invalid";
  if (opensMs === null || closesMs === null || closesMs < opensMs) {
    blockers.push(blocker("invalid-snapshot"));
  } else if (nowMs < opensMs) {
    windowState = "before";
    blockers.push(blocker("window-not-open"));
  } else if (nowMs > closesMs) {
    windowState = "after";
    blockers.push(blocker("window-closed"));
  } else {
    windowState = "open";
  }

  if (!snapshot.confirmation) {
    blockers.push(blocker("not-server-confirmed"));
  } else {
    const { confirmation } = snapshot;
    if (
      confirmation.credentialId !== snapshot.credentialId ||
      confirmation.actorId !== snapshot.actorId ||
      !confirmation.confirmationId
    ) {
      blockers.push(blocker("confirmation-mismatch"));
    }
    const confirmedMs = parseTime(confirmation.confirmedAt);
    if (confirmedMs === null || confirmedMs > nowMs) {
      blockers.push(blocker("invalid-snapshot"));
    } else if (nowMs - confirmedMs > MAX_CONFIRMATION_AGE_MS) {
      blockers.push(blocker("confirmation-stale"));
    }
  }

  if (snapshot.credentialStatus === "expired") {
    blockers.push(blocker("credential-expired"));
  } else if (snapshot.credentialStatus === "revoked") {
    blockers.push(blocker("credential-revoked"));
  } else if (snapshot.credentialStatus === "suspended") {
    blockers.push(blocker("credential-suspended"));
  }

  if (snapshot.issuerStatus !== "active") {
    blockers.push(blocker("issuer-not-active"));
  }
  if (snapshot.proofLineage.length === 0) {
    blockers.push(blocker("lineage-unknown"));
  }
  if (snapshot.acknowledgedPolicyVersion !== snapshot.policyVersion) {
    blockers.push(blocker("policy-not-acknowledged"));
  }
  if (snapshot.actorRole === "viewer") {
    blockers.push(blocker("not-authorized"));
  }

  const submitted = new Set(snapshot.submittedEvidence);
  const missingEvidence = snapshot.requiredEvidence.filter(
    (item) => !submitted.has(item),
  );
  if (missingEvidence.length > 0) {
    blockers.push(blocker("evidence-missing"));
  }

  // De-duplicate while preserving deterministic order.
  const seen = new Set<RenewalBlockerCode>();
  const unique = blockers.filter((item) => {
    if (seen.has(item.code)) return false;
    seen.add(item.code);
    return true;
  });

  return {
    eligible: unique.length === 0,
    blockers: unique,
    missingEvidence,
    windowState,
    evaluatedAt: now.toISOString(),
  };
}
