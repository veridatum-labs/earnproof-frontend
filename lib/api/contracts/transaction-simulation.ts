/**
 * Contract transaction simulation review (#442).
 *
 * Presents the simulated operation, contract identity, resource use,
 * authorization entries, expected events, and stable rejection codes
 * before signing. Raw transaction envelopes (XDR) are never part of the
 * public shape: `toPublicSimulationReview` allowlists fields, so a
 * secret-bearing envelope attached to a simulation record cannot be
 * rendered, logged, or copied from this surface.
 *
 * Signing is enabled only when every gate passes, evaluated in a fixed
 * order so the rejection code is deterministic:
 * 1. malformed operation/contract identity (`invalid-simulation`);
 * 2. failed simulation (`simulation-failed`, carrying the stable
 *    server rejection code when present);
 * 3. stale simulation: more than 20 ledgers old (`stale-simulation`);
 *    exactly 20 ledgers is still fresh;
 * 4. resource use above a bound (`resource-limit-exceeded`); exactly at
 *    a bound is allowed;
 * 5. an authorization entry expiring at or before the current ledger
 *    (`authorization-expired`);
 * 6. the connected signer is not among the authorization entries when
 *    entries exist (`unauthorized-signer`).
 */

import { isValidContractId } from "@/lib/api/contract-migration";

export type SimulationRejectionCode =
  | "invalid-simulation"
  | "simulation-failed"
  | "stale-simulation"
  | "resource-limit-exceeded"
  | "authorization-expired"
  | "unauthorized-signer"
  | "contract-rejected"
  | "insufficient-balance"
  | "sequence-mismatch"
  | "unknown";

export type SimulationAuthorizationEntry = {
  /** Signer address the entry authorizes (public key, never a secret). */
  address: string;
  /** Bounded scope labels, e.g. the invoked function name. */
  scopes: string[];
  /** Ledger at which this entry stops being valid. */
  expiresAtLedger: number;
};

export type SimulationExpectedEvent = {
  type: string;
  /** Bounded, non-sensitive topic labels. */
  topics: string[];
};

export type TransactionSimulationReview = {
  status: "succeeded" | "failed";
  operation: {
    type: string;
    functionName: string;
    contractId: string;
    contractLabel: string | null;
  };
  resources: {
    cpuInstructions: number;
    memoryBytes: number;
    readBytes: number;
    writeBytes: number;
    feeStroops: number;
  };
  authorizationEntries: SimulationAuthorizationEntry[];
  expectedEvents: SimulationExpectedEvent[];
  /** Stable server rejection code when status is "failed". */
  rejectionCode: SimulationRejectionCode | null;
  simulatedAtLedger: number;
};

export const SIMULATION_MAX_AGE_LEDGERS = 20;
export const SIMULATION_RESOURCE_LIMITS = {
  cpuInstructions: 100_000_000,
  memoryBytes: 41_943_040,
  readBytes: 1_048_576,
  writeBytes: 1_048_576,
  feeStroops: 10_000_000,
} as const;
export const SIMULATION_MAX_AUTH_ENTRIES = 10;
export const SIMULATION_MAX_EXPECTED_EVENTS = 20;

const STABLE_REJECTION_CODES: ReadonlySet<string> = new Set([
  "contract-rejected",
  "insufficient-balance",
  "sequence-mismatch",
  "authorization-expired",
  "unauthorized-signer",
  "resource-limit-exceeded",
  "unknown",
]);

/** Maps any server string to a stable code; free text never passes through. */
export function normalizeRejectionCode(
  raw: string | null | undefined,
): SimulationRejectionCode {
  if (raw && STABLE_REJECTION_CODES.has(raw)) {
    return raw as SimulationRejectionCode;
  }
  return "unknown";
}

function boundedStrings(values: readonly string[], limit: number): string[] {
  return values
    .filter((value) => typeof value === "string" && value.length > 0)
    .slice(0, limit)
    .map((value) => value.slice(0, 64));
}

/**
 * Allowlist projection. Any `xdr`, envelope, secret key, or raw error
 * field on the source record is dropped, and lists are bounded.
 */
export function toPublicSimulationReview(
  record: TransactionSimulationReview & Record<string, unknown>,
): TransactionSimulationReview {
  return {
    status: record.status,
    operation: {
      type: record.operation.type,
      functionName: record.operation.functionName,
      contractId: record.operation.contractId,
      contractLabel: record.operation.contractLabel,
    },
    resources: { ...record.resources },
    authorizationEntries: record.authorizationEntries
      .slice(0, SIMULATION_MAX_AUTH_ENTRIES)
      .map((entry) => ({
        address: entry.address,
        scopes: boundedStrings(entry.scopes, 8),
        expiresAtLedger: entry.expiresAtLedger,
      })),
    expectedEvents: record.expectedEvents
      .slice(0, SIMULATION_MAX_EXPECTED_EVENTS)
      .map((event) => ({
        type: event.type,
        topics: boundedStrings(event.topics, 8),
      })),
    rejectionCode:
      record.status === "failed"
        ? normalizeRejectionCode(record.rejectionCode)
        : null,
    simulatedAtLedger: record.simulatedAtLedger,
  };
}

export type SimulationSigningDecision =
  | { canSign: true; code: "allowed" }
  | { canSign: false; code: SimulationRejectionCode };

export function evaluateSimulationSigning(
  review: TransactionSimulationReview,
  context: { currentLedger: number; signerAddress: string | null },
): SimulationSigningDecision {
  const { operation, resources } = review;
  if (
    !operation.type ||
    !operation.functionName ||
    !isValidContractId(operation.contractId) ||
    !Number.isInteger(review.simulatedAtLedger) ||
    review.simulatedAtLedger < 0 ||
    !Number.isInteger(context.currentLedger) ||
    context.currentLedger < review.simulatedAtLedger
  ) {
    return { canSign: false, code: "invalid-simulation" };
  }
  if (review.status === "failed") {
    return {
      canSign: false,
      code: review.rejectionCode
        ? normalizeRejectionCode(review.rejectionCode)
        : "simulation-failed",
    };
  }
  if (context.currentLedger - review.simulatedAtLedger > SIMULATION_MAX_AGE_LEDGERS) {
    return { canSign: false, code: "stale-simulation" };
  }
  for (const key of Object.keys(SIMULATION_RESOURCE_LIMITS) as Array<
    keyof typeof SIMULATION_RESOURCE_LIMITS
  >) {
    const value = resources[key];
    if (!Number.isFinite(value) || value < 0 || value > SIMULATION_RESOURCE_LIMITS[key]) {
      return { canSign: false, code: "resource-limit-exceeded" };
    }
  }
  for (const entry of review.authorizationEntries) {
    if (
      !Number.isInteger(entry.expiresAtLedger) ||
      entry.expiresAtLedger <= context.currentLedger
    ) {
      return { canSign: false, code: "authorization-expired" };
    }
  }
  if (
    review.authorizationEntries.length > 0 &&
    (!context.signerAddress ||
      !review.authorizationEntries.some(
        (entry) => entry.address === context.signerAddress,
      ))
  ) {
    return { canSign: false, code: "unauthorized-signer" };
  }
  return { canSign: true, code: "allowed" };
}

export function simulationRejectionLabel(code: SimulationRejectionCode): string {
  switch (code) {
    case "invalid-simulation":
      return "The simulation result is malformed. Re-simulate before signing.";
    case "simulation-failed":
      return "Simulation failed. Signing is disabled.";
    case "stale-simulation":
      return "This simulation is stale. Re-simulate before signing.";
    case "resource-limit-exceeded":
      return "Simulated resource use exceeds the review limit.";
    case "authorization-expired":
      return "An authorization entry has expired. Re-simulate before signing.";
    case "unauthorized-signer":
      return "The connected wallet is not an authorized signer for this operation.";
    case "contract-rejected":
      return "The contract rejected the simulated operation.";
    case "insufficient-balance":
      return "The simulated operation would exceed the available balance.";
    case "sequence-mismatch":
      return "The transaction sequence no longer matches. Re-simulate before signing.";
    default:
      return "Simulation failed for an unknown reason. Signing is disabled.";
  }
}
