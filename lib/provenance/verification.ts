import type { ProvenanceV1 } from "./schema";
import { ProvenanceV1Schema } from "./schema";

/**
 * Pinned list of trusted signers for release provenance.
 * Only signatures from these addresses are considered valid.
 */
const TRUSTED_SIGNERS = new Set([
  "releases@earnproof.com",
  "security@earnproof.com",
]);

/**
 * Maximum age for a provenance document: 90 days in milliseconds.
 */
const MAX_PROVENANCE_AGE_MS = 90 * 24 * 60 * 60 * 1000;

export interface VerificationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Verify a provenance document against security constraints.
 *
 * Checks:
 * - Zod schema validation
 * - Digest format (sha256:<64-hex-chars>)
 * - Signature format (128 hex characters)
 * - Signer is in trusted list
 * - Timestamp is recent (< 90 days old)
 */
export function verifyProvenance(data: unknown): VerificationResult {
  const errors: string[] = [];

  // Schema validation
  const schemaResult = ProvenanceV1Schema.safeParse(data);
  if (!schemaResult.success) {
    return {
      valid: false,
      errors: ["Invalid provenance schema: " + schemaResult.error.message],
    };
  }

  const provenance = schemaResult.data;

  // Signer validation
  if (!TRUSTED_SIGNERS.has(provenance.signer)) {
    errors.push(
      `Signer not in trusted list: ${provenance.signer}`
    );
  }

  // Timestamp validation
  const timestampError = validateTimestamp(provenance.timestamp);
  if (timestampError) {
    errors.push(timestampError);
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

function validateTimestamp(timestamp: string): string | null {
  try {
    const date = new Date(timestamp);
    const now = new Date();
    const ageMs = now.getTime() - date.getTime();

    if (ageMs < 0) {
      return "Timestamp is in the future";
    }

    if (ageMs > MAX_PROVENANCE_AGE_MS) {
      const days = Math.floor(ageMs / (24 * 60 * 60 * 1000));
      return `Provenance is stale (${days} days old, max 90 days)`;
    }

    return null;
  } catch {
    return "Invalid timestamp format";
  }
}

/**
 * Extract human-readable field names from a provenance document.
 * Used for display purposes.
 */
export function getProvenanceFieldLabels(): Record<keyof ProvenanceV1, string> {
  return {
    version: "Version",
    timestamp: "Timestamp",
    digest: "Digest",
    signature: "Signature",
    signer: "Signed by",
    metadata: "Metadata",
  };
}
