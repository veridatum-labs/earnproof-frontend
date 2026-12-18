import type { ProofListItem } from "@/lib/api/proofs-list";
import type {
  ProofLineageNode,
  ProofLineageRecord,
  ProofRenewalIntent,
} from "@/lib/validation/proof-renewal";

export const TEST_TENANT_ID = "tenant-1";
export const TEST_ISSUER_ID = "issuer-1";

export function makeProofItem(patch: Partial<ProofListItem> = {}): ProofListItem {
  return {
    id: "proof-1",
    type: "MINIMUM_INCOME",
    status: "VALID",
    issuerId: TEST_ISSUER_ID,
    issuerName: "Acme Issuer",
    createdAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2026-02-01T00:00:00.000Z",
    revokedAt: null,
    summary: { assetCode: "USDC", assetIssuer: "GISSUER" },
    ...patch,
  };
}

export function makeLineageNode(patch: Partial<ProofLineageNode> = {}): ProofLineageNode {
  return {
    proofId: "proof-2",
    issuerId: TEST_ISSUER_ID,
    type: "MINIMUM_INCOME",
    linkedAt: "2026-01-10T00:00:00.000Z",
    immutable: true,
    ...patch,
  };
}

export function makeRenewalIntent(patch: Partial<ProofRenewalIntent> = {}): ProofRenewalIntent {
  return {
    id: "intent-1",
    tenantId: TEST_TENANT_ID,
    network: "testnet",
    predecessorId: "proof-1",
    predecessorType: "MINIMUM_INCOME",
    status: "OPEN",
    version: 1,
    expiresAt: "2099-01-02T00:00:00.000Z",
    createdAt: "2026-01-01T00:00:00.000Z",
    completedAt: null,
    cancelledAt: null,
    successorId: null,
    auditRef: "audit-intent-1",
    ...patch,
  };
}

export function makeLineageRecord(patch: Partial<ProofLineageRecord> = {}): ProofLineageRecord {
  return {
    proofId: "proof-1",
    tenantId: TEST_TENANT_ID,
    network: "testnet",
    version: 1,
    predecessor: null,
    successor: null,
    activeIntent: null,
    auditRef: "audit-lineage-1",
    ...patch,
  };
}
