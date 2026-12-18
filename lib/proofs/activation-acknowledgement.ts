import { z } from "zod";

export const MAX_DISPLAY_ACKNOWLEDGERS = 50;

export const ACTIVATION_ACKNOWLEDGER_ROLES = [
  "ISSUER",
  "SUBJECT",
  "ORGANIZATION_ADMIN",
  "WITNESS",
] as const;

export type ActivationAcknowledgerRole = (typeof ACTIVATION_ACKNOWLEDGER_ROLES)[number];

export const activationAcknowledgerSchema = z.object({
  acknowledgerId: z.string().min(1),
  role: z.enum(ACTIVATION_ACKNOWLEDGER_ROLES),
  label: z.string().min(1),
});

export type ActivationAcknowledger = z.infer<typeof activationAcknowledgerSchema>;

export const activationCommitmentSchema = z.object({
  acknowledgerId: z.string().min(1),
  proofId: z.string().min(1),
  network: z.enum(["testnet", "public"]),
  commitmentHash: z.string().regex(/^[a-fA-F0-9]{64}$/),
  committedAt: z.iso.datetime(),
});

export type ActivationCommitment = z.infer<typeof activationCommitmentSchema>;

export const proofActivationAcknowledgementEvidenceSchema = z.object({
  proofId: z.string().min(1),
  network: z.enum(["testnet", "public"]),
  requiredThreshold: z.number().int().positive(),
  requiredAcknowledgers: z.array(activationAcknowledgerSchema).min(1),
  commitments: z.array(activationCommitmentSchema),
  activatesAt: z.iso.datetime(),
  activationDeadlineAt: z.iso.datetime().nullable(),
  observedAt: z.iso.datetime(),
  staleAfter: z.iso.datetime(),
  auditRef: z.string().min(1),
});

export type ProofActivationAcknowledgementEvidence = z.infer<
  typeof proofActivationAcknowledgementEvidenceSchema
>;

export type AuthoritativeProofStatus =
  | "valid"
  | "expired"
  | "revoked"
  | "unknown"
  | "invalid"
  | "pending";

export type ActivationEvidenceState =
  | "activated"
  | "quorum_met_pending_activation"
  | "quorum_met_awaiting_server_validity"
  | "awaiting_acknowledgements"
  | "deadline_expired"
  | "stale_evidence"
  | "superseded_by_authoritative_status";

export type AcknowledgerProgressRow = {
  acknowledger: ActivationAcknowledger;
  committed: boolean;
  commitmentHashPreview: string | null;
  committedAt: string | null;
};

export type EvaluatedActivationEvidence = {
  state: ActivationEvidenceState;
  completedCount: number;
  requiredCount: number;
  totalRequiredAcknowledgers: number;
  quorumMet: boolean;
  stale: boolean;
  activationBoundaryReached: boolean;
  deadlineExpired: boolean;
  authoritativeValid: boolean;
  ignoredCommitmentCount: number;
  hiddenAcknowledgerCount: number;
  rows: AcknowledgerProgressRow[];
};

const ROLE_LABELS: Record<ActivationAcknowledgerRole, string> = {
  ISSUER: "Issuer",
  SUBJECT: "Subject",
  ORGANIZATION_ADMIN: "Organization Admin",
  WITNESS: "Witness",
};

export function getAcknowledgerRoleLabel(role: ActivationAcknowledgerRole): string {
  return ROLE_LABELS[role];
}

export function truncateCommitmentHash(hash: string): string {
  if (hash.length <= 20) {
    return hash;
  }
  return `${hash.slice(0, 10)}...${hash.slice(-8)}`;
}

/**
 * Safely parses unknown activation evidence payload. Returns null on invalid
 * structure rather than throwing or guessing missing fields.
 */
export function parseActivationEvidence(
  value: unknown,
): ProofActivationAcknowledgementEvidence | null {
  const parsed = proofActivationAcknowledgementEvidenceSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * Exact boundary: evidence is stale when now >= Date.parse(staleAfter),
 * timestamps are invalid, or observedAt is in the future relative to now.
 */
export function isEvidenceStale(
  evidence: Pick<ProofActivationAcknowledgementEvidence, "observedAt" | "staleAfter">,
  now: number = Date.now(),
): boolean {
  const observedMs = Date.parse(evidence.observedAt);
  const staleMs = Date.parse(evidence.staleAfter);
  if (!Number.isFinite(observedMs) || !Number.isFinite(staleMs)) {
    return true;
  }
  return observedMs > now || now >= staleMs;
}

/**
 * Deterministically evaluates activation acknowledgement evidence against the
 * authoritative proof status and exact time boundaries.
 *
 * Acknowledgement progress never substitutes for authoritative proof validity.
 */
export function evaluateActivationEvidence(
  evidence: ProofActivationAcknowledgementEvidence,
  authoritativeStatus: AuthoritativeProofStatus,
  now: number = Date.now(),
): EvaluatedActivationEvidence {
  // Deduplicate and deterministically sort required acknowledgers.
  const acknowledgerMap = new Map<string, ActivationAcknowledger>();
  for (const ack of evidence.requiredAcknowledgers) {
    if (!acknowledgerMap.has(ack.acknowledgerId)) {
      acknowledgerMap.set(ack.acknowledgerId, ack);
    }
  }
  const sortedAcknowledgers = Array.from(acknowledgerMap.values()).sort((a, b) => {
    const roleDiff = a.role.localeCompare(b.role);
    return roleDiff !== 0 ? roleDiff : a.acknowledgerId.localeCompare(b.acknowledgerId);
  });

  const requiredCount = Math.min(
    Math.max(1, evidence.requiredThreshold),
    sortedAcknowledgers.length,
  );

  const activatesMs = Date.parse(evidence.activatesAt);
  const deadlineMs = evidence.activationDeadlineAt
    ? Date.parse(evidence.activationDeadlineAt)
    : null;
  const stale = isEvidenceStale(evidence, now);
  const activationBoundaryReached = Number.isFinite(activatesMs) && now >= activatesMs;
  const deadlineExpired =
    deadlineMs !== null && (!Number.isFinite(deadlineMs) || now >= deadlineMs);

  // Filter commitments strictly by proofId, network, authorized acknowledger,
  // non-future committedAt, and pre-deadline boundary.
  const validCommitments = new Map<string, ActivationCommitment>();
  let ignoredCommitmentCount = 0;

  for (const commitment of evidence.commitments) {
    const committedMs = Date.parse(commitment.committedAt);
    const authorized = acknowledgerMap.has(commitment.acknowledgerId);
    const matchesScope =
      commitment.proofId === evidence.proofId && commitment.network === evidence.network;
    const validTime =
      Number.isFinite(committedMs) &&
      committedMs <= now &&
      (deadlineMs === null || (Number.isFinite(deadlineMs) && committedMs < deadlineMs));

    if (!authorized || !matchesScope || !validTime) {
      ignoredCommitmentCount += 1;
      continue;
    }

    const existing = validCommitments.get(commitment.acknowledgerId);
    if (!existing || committedMs < Date.parse(existing.committedAt)) {
      validCommitments.set(commitment.acknowledgerId, commitment);
    }
  }

  const completedCount = validCommitments.size;
  const quorumMet = completedCount >= requiredCount;
  const authoritativeValid = authoritativeStatus === "valid";

  let state: ActivationEvidenceState;
  if (
    authoritativeStatus === "revoked" ||
    authoritativeStatus === "invalid" ||
    authoritativeStatus === "expired" ||
    authoritativeStatus === "unknown"
  ) {
    state = "superseded_by_authoritative_status";
  } else if (stale) {
    state = "stale_evidence";
  } else if (deadlineExpired && !quorumMet) {
    state = "deadline_expired";
  } else if (!quorumMet) {
    state = "awaiting_acknowledgements";
  } else if (!activationBoundaryReached) {
    state = "quorum_met_pending_activation";
  } else if (authoritativeValid) {
    state = "activated";
  } else {
    state = "quorum_met_awaiting_server_validity";
  }

  const bounded = sortedAcknowledgers.slice(0, MAX_DISPLAY_ACKNOWLEDGERS);
  const rows: AcknowledgerProgressRow[] = bounded.map((acknowledger) => {
    const commitment = validCommitments.get(acknowledger.acknowledgerId) ?? null;
    return {
      acknowledger,
      committed: Boolean(commitment),
      commitmentHashPreview: commitment ? truncateCommitmentHash(commitment.commitmentHash) : null,
      committedAt: commitment?.committedAt ?? null,
    };
  });

  return {
    state,
    completedCount,
    requiredCount,
    totalRequiredAcknowledgers: sortedAcknowledgers.length,
    quorumMet,
    stale,
    activationBoundaryReached,
    deadlineExpired,
    authoritativeValid,
    ignoredCommitmentCount,
    hiddenAcknowledgerCount: Math.max(0, sortedAcknowledgers.length - MAX_DISPLAY_ACKNOWLEDGERS),
    rows,
  };
}
