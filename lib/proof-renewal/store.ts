import { appConfig } from "@/config/app";
import { apiClient, bearer } from "@/lib/api/client";
import { ApiError } from "@/lib/errors";
import { readStoredSession } from "@/lib/session";
import { validateApiResponse } from "@/lib/validation/runtime-response";
import {
  isCompatibleRenewalType,
  isRenewalIntentActive,
  proofLineageRecordSchema,
  proofRenewalIntentSchema,
  type ProofLineageNode,
  type ProofLineageRecord,
  type ProofRenewalIntent,
} from "@/lib/validation/proof-renewal";
import type { ProofListItem } from "@/lib/api/proofs-list";

export type { ProofLineageNode, ProofLineageRecord, ProofRenewalIntent };

export class DuplicateSuccessorError extends Error {
  constructor(message = "This proof has already been renewed; a proof can only have one successor.") {
    super(message);
    this.name = "DuplicateSuccessorError";
  }
}

export class RenewalCycleError extends Error {
  constructor(message = "This renewal would create a cycle in the predecessor/successor chain.") {
    super(message);
    this.name = "RenewalCycleError";
  }
}

function resolveAuthHeaders(tenantId: string, token?: string): Record<string, string> {
  if (!tenantId || !tenantId.trim()) {
    throw new Error("A tenant scope is required for proof renewal and lineage.");
  }
  const resolvedToken = token?.trim() || readStoredSession()?.token || "";
  if (!resolvedToken) {
    throw new Error("Authentication required for proof renewal and lineage.");
  }
  return {
    ...bearer(resolvedToken),
    "X-Tenant-Id": tenantId,
  };
}

function proofPath(proofId: string): string {
  return `/proofs/${encodeURIComponent(proofId)}`;
}

function ifMatch(version: number): Record<string, string> {
  return { "If-Match": `"${version}"` };
}

function assertIntent(
  value: unknown,
  expectedTenantId: string,
  expectedPredecessorId: string,
): ProofRenewalIntent {
  const intent = validateApiResponse(proofRenewalIntentSchema, value);
  if (
    intent.tenantId !== expectedTenantId ||
    intent.network !== appConfig.stellarNetwork ||
    intent.predecessorId !== expectedPredecessorId
  ) {
    throw new Error("Renewal intent tenant, network, or proof scope mismatch.");
  }
  if (intent.successorId && intent.successorId === intent.predecessorId) {
    throw new RenewalCycleError();
  }
  if (intent.status === "COMPLETED" && (!intent.completedAt || !intent.successorId)) {
    throw new Error("Renewal completion was not confirmed.");
  }
  if (intent.status === "CANCELLED" && !intent.cancelledAt) {
    throw new Error("Renewal cancellation was not confirmed.");
  }
  return intent;
}

function assertLineage(
  value: unknown,
  expectedTenantId: string,
  expectedProofId: string,
): ProofLineageRecord {
  const lineage = validateApiResponse(proofLineageRecordSchema, value);
  if (
    lineage.proofId !== expectedProofId ||
    lineage.tenantId !== expectedTenantId ||
    lineage.network !== appConfig.stellarNetwork
  ) {
    throw new Error("Proof lineage tenant, network, or proof scope mismatch.");
  }
  if (lineage.predecessor) {
    if (!lineage.predecessor.immutable) {
      throw new Error("Predecessor lineage reference must be immutable.");
    }
    if (lineage.predecessor.proofId === expectedProofId) {
      throw new RenewalCycleError();
    }
  }
  if (lineage.successor) {
    if (lineage.successor.proofId === expectedProofId) {
      throw new RenewalCycleError();
    }
    if (lineage.predecessor && lineage.predecessor.proofId === lineage.successor.proofId) {
      throw new RenewalCycleError();
    }
  }
  const activeIntent = lineage.activeIntent
    ? assertIntent(lineage.activeIntent, expectedTenantId, expectedProofId)
    : null;

  return {
    ...lineage,
    activeIntent,
  };
}

/**
 * Fetches authoritative tenant- and network-scoped lineage for a proof.
 * Legacy localStorage keys (earnproof.proof-renewals.*) are never read or
 * migrated; supersession is never inferred from browser storage.
 */
export async function getProofLineage(
  tenantId: string,
  proofId: string,
  options: { token?: string; signal?: AbortSignal } = {},
): Promise<ProofLineageRecord> {
  const params = new URLSearchParams({
    tenantId,
    network: appConfig.stellarNetwork,
  });
  const response = await apiClient<unknown>({
    path: `${proofPath(proofId)}/lineage?${params.toString()}`,
    method: "GET",
    headers: resolveAuthHeaders(tenantId, options.token),
    signal: options.signal,
    skipCoalescing: true,
  });
  return assertLineage(response, tenantId, proofId);
}

/**
 * Creates or idempotently recovers a server-backed renewal intent.
 * Retrying with the same Idempotency-Key never creates multiple successors.
 */
export async function createRenewalIntent(
  tenantId: string,
  predecessorId: string,
  predecessorType: ProofListItem["type"],
  idempotencyKey: string,
  options: { token?: string; signal?: AbortSignal; now?: number } = {},
): Promise<ProofRenewalIntent> {
  if (!idempotencyKey || !idempotencyKey.trim()) {
    throw new Error("An idempotency key is required to start proof renewal.");
  }
  const now = options.now ?? Date.now();
  try {
    const response = await apiClient<unknown>({
      path: `${proofPath(predecessorId)}/renewals`,
      method: "POST",
      headers: {
        ...resolveAuthHeaders(tenantId, options.token),
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        tenantId,
        network: appConfig.stellarNetwork,
        predecessorType,
      }),
      signal: options.signal,
    });
    const intent = assertIntent(response, tenantId, predecessorId);
    if (intent.status === "OPEN" && now >= Date.parse(intent.expiresAt)) {
      throw new Error("Renewal intent has expired. Refresh lineage before retrying.");
    }
    return intent;
  } catch (error) {
    if (error instanceof ApiError && error.status === 409 && /already renewed|duplicate/i.test(error.message)) {
      throw new DuplicateSuccessorError(error.message);
    }
    throw error;
  }
}

/**
 * Atomically binds a newly created compatible successor proof to an open
 * renewal intent with If-Match optimistic concurrency and Idempotency-Key
 * replay protection, keeping the predecessor proof immutable.
 */
export async function completeRenewalIntent(
  tenantId: string,
  intent: ProofRenewalIntent,
  successor: { id: string; type: ProofListItem["type"] },
  idempotencyKey: string,
  options: { token?: string; signal?: AbortSignal; now?: number } = {},
): Promise<ProofLineageRecord> {
  if (!idempotencyKey || !idempotencyKey.trim()) {
    throw new Error("An idempotency key is required to complete proof renewal.");
  }
  const now = options.now ?? Date.now();
  if (!isRenewalIntentActive(intent, tenantId, appConfig.stellarNetwork, now)) {
    throw new Error("Renewal intent is expired or no longer open. Refresh lineage.");
  }
  if (successor.id === intent.predecessorId) {
    throw new RenewalCycleError();
  }
  if (!isCompatibleRenewalType(intent.predecessorType, successor.type)) {
    throw new Error("Renewal must produce the same proof type as the original.");
  }

  try {
    const response = await apiClient<unknown>({
      path: `${proofPath(intent.predecessorId)}/renewals/${encodeURIComponent(intent.id)}/complete`,
      method: "POST",
      headers: {
        ...resolveAuthHeaders(tenantId, options.token),
        ...ifMatch(intent.version),
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        tenantId,
        network: appConfig.stellarNetwork,
        successorId: successor.id,
        successorType: successor.type,
      }),
      signal: options.signal,
    });

    const lineage = assertLineage(response, tenantId, intent.predecessorId);
    if (!lineage.successor || lineage.successor.proofId !== successor.id) {
      throw new Error("Server did not confirm the successor lineage link.");
    }
    return lineage;
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      if (/cycle/i.test(error.message)) {
        throw new RenewalCycleError(error.message);
      }
      if (/already renewed|duplicate/i.test(error.message)) {
        throw new DuplicateSuccessorError(error.message);
      }
    }
    throw error;
  }
}

/**
 * Cancels an open renewal intent using If-Match optimistic concurrency.
 */
export async function cancelRenewalIntent(
  tenantId: string,
  intent: ProofRenewalIntent,
  options: { token?: string; signal?: AbortSignal } = {},
): Promise<ProofRenewalIntent> {
  if (
    intent.tenantId !== tenantId ||
    intent.network !== appConfig.stellarNetwork ||
    intent.status !== "OPEN"
  ) {
    throw new Error("Only an active renewal intent in the current tenant and network can be cancelled.");
  }

  const response = await apiClient<unknown>({
    path: `${proofPath(intent.predecessorId)}/renewals/${encodeURIComponent(intent.id)}/cancel`,
    method: "POST",
    headers: {
      ...resolveAuthHeaders(tenantId, options.token),
      ...ifMatch(intent.version),
    },
    signal: options.signal,
  });

  const cancelled = assertIntent(response, tenantId, intent.predecessorId);
  if (cancelled.id !== intent.id || cancelled.version <= intent.version || cancelled.status !== "CANCELLED") {
    throw new Error("Renewal cancellation was not confirmed.");
  }
  return cancelled;
}
