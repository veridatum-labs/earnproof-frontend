import type {
  ActivationAcknowledger,
  ActivationCommitment,
  ProofActivationAcknowledgementEvidence,
} from "@/lib/proofs/activation-acknowledgement";

export const HASH_1 = "1".repeat(64);
export const HASH_2 = "2".repeat(64);
export const HASH_3 = "3".repeat(64);

export function makeAcknowledger(
  patch: Partial<ActivationAcknowledger> = {},
): ActivationAcknowledger {
  return {
    acknowledgerId: "ack-issuer-1",
    role: "ISSUER",
    label: "Acme Payroll Issuer",
    ...patch,
  };
}

export function makeCommitment(
  patch: Partial<ActivationCommitment> = {},
): ActivationCommitment {
  return {
    acknowledgerId: "ack-issuer-1",
    proofId: "proof-delayed-1",
    network: "testnet",
    commitmentHash: HASH_1,
    committedAt: "2026-06-01T10:00:00.000Z",
    ...patch,
  };
}

export function makeActivationEvidence(
  patch: Partial<ProofActivationAcknowledgementEvidence> = {},
): ProofActivationAcknowledgementEvidence {
  return {
    proofId: "proof-delayed-1",
    network: "testnet",
    requiredThreshold: 2,
    requiredAcknowledgers: [
      makeAcknowledger({ acknowledgerId: "ack-issuer-1", role: "ISSUER", label: "Acme Payroll Issuer" }),
      makeAcknowledger({ acknowledgerId: "ack-admin-1", role: "ORGANIZATION_ADMIN", label: "Org Compliance Officer" }),
    ],
    commitments: [
      makeCommitment({ acknowledgerId: "ack-issuer-1", commitmentHash: HASH_1 }),
    ],
    activatesAt: "2026-06-01T12:00:00.000Z",
    activationDeadlineAt: "2026-06-01T18:00:00.000Z",
    observedAt: "2026-06-01T10:05:00.000Z",
    staleAfter: "2026-06-01T10:35:00.000Z",
    auditRef: "audit-act-1",
    ...patch,
  };
}
