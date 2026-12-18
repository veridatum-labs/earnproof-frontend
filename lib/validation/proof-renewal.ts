import { z } from "zod";
import type { ProofListItem } from "@/lib/api/proofs-list";

export type RenewalEligibility =
  | { eligible: true }
  | { eligible: false; reason: string };

export const PROOF_TYPES = ["MINIMUM_INCOME", "PAYMENT_RECEIPT", "RECURRING_INCOME"] as const;
export const RENEWAL_NETWORKS = ["testnet", "public"] as const;
export const RENEWAL_INTENT_STATUSES = ["OPEN", "COMPLETED", "CANCELLED", "EXPIRED"] as const;

export const proofTypeSchema = z.enum(PROOF_TYPES);
export const renewalNetworkSchema = z.enum(RENEWAL_NETWORKS);
export const renewalIntentStatusSchema = z.enum(RENEWAL_INTENT_STATUSES);

export type RenewalNetwork = z.infer<typeof renewalNetworkSchema>;
export type RenewalIntentStatus = z.infer<typeof renewalIntentStatusSchema>;

export const proofLineageNodeSchema = z.object({
  proofId: z.string().min(1),
  issuerId: z.string().min(1),
  type: proofTypeSchema,
  linkedAt: z.iso.datetime(),
  immutable: z.boolean(),
});

export type ProofLineageNode = z.infer<typeof proofLineageNodeSchema>;

export const proofRenewalIntentSchema = z.object({
  id: z.string().min(1),
  tenantId: z.string().min(1),
  network: renewalNetworkSchema,
  predecessorId: z.string().min(1),
  predecessorType: proofTypeSchema,
  status: renewalIntentStatusSchema,
  version: z.number().int().positive(),
  expiresAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
  cancelledAt: z.iso.datetime().nullable(),
  successorId: z.string().min(1).nullable(),
  auditRef: z.string().min(1),
});

export type ProofRenewalIntent = z.infer<typeof proofRenewalIntentSchema>;

export const proofLineageRecordSchema = z.object({
  proofId: z.string().min(1),
  tenantId: z.string().min(1),
  network: renewalNetworkSchema,
  version: z.number().int().positive(),
  predecessor: proofLineageNodeSchema.nullable(),
  successor: proofLineageNodeSchema.nullable(),
  activeIntent: proofRenewalIntentSchema.nullable(),
  auditRef: z.string().min(1),
});

export type ProofLineageRecord = z.infer<typeof proofLineageRecordSchema>;

/**
 * Whether `predecessor` can be renewed by the given caller (#168 / #316).
 *
 * - Revoked proofs can never be renewed.
 * - Only the proof's own issuer owner may renew it.
 * - Expired (non-revoked) proofs remain eligible for renewal.
 * - Server-side lineage determines whether a successor already exists.
 */
export function checkRenewalEligibility(
  predecessor: ProofListItem,
  callerIssuerId: string,
): RenewalEligibility {
  if (predecessor.revokedAt !== null || predecessor.status === "REVOKED") {
    return { eligible: false, reason: "A revoked proof cannot be renewed." };
  }

  if (predecessor.issuerId !== callerIssuerId) {
    return {
      eligible: false,
      reason: "Only the issuer that created this proof can renew it.",
    };
  }

  return { eligible: true };
}

export function isCompatibleRenewalType(
  predecessorType: ProofListItem["type"],
  successorType: ProofListItem["type"],
): boolean {
  return predecessorType === successorType;
}

/**
 * Exact boundary: a renewal intent is expired when status === "EXPIRED" or
 * now >= Date.parse(intent.expiresAt).
 */
export function isRenewalIntentExpired(
  intent: Pick<ProofRenewalIntent, "status" | "expiresAt"> | null,
  now: number = Date.now(),
): boolean {
  if (!intent) {
    return false;
  }
  if (intent.status === "EXPIRED") {
    return true;
  }
  const expiresMs = Date.parse(intent.expiresAt);
  return !Number.isFinite(expiresMs) || now >= expiresMs;
}

/**
 * Exact boundary: an intent is active only when bound to the expected tenant
 * and network, in OPEN status, and now < Date.parse(intent.expiresAt).
 */
export function isRenewalIntentActive(
  intent: ProofRenewalIntent | null,
  tenantId: string,
  network: RenewalNetwork,
  now: number = Date.now(),
): intent is ProofRenewalIntent {
  if (!intent || intent.tenantId !== tenantId || intent.network !== network) {
    return false;
  }
  if (intent.status !== "OPEN") {
    return false;
  }
  const expiresMs = Date.parse(intent.expiresAt);
  return Number.isFinite(expiresMs) && now < expiresMs;
}
