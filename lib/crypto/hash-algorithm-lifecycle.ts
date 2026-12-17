/**
 * Hash algorithm lifecycle management for cryptographic commitments (#397).
 *
 * Proofs and schemas may reference hash algorithms that are pending adoption,
 * currently supported, deprecated, or entirely unsupported. This module:
 *
 * - Parses algorithm identifiers from commitment hashes and signatures
 * - Classifies algorithms by their lifecycle stage
 * - Provides compatibility checks and support status
 * - Generates migration guidance when needed
 * - Preserves the signed algorithm identifier (never upgrades)
 *
 * The UI uses this classification to show lifecycle warnings without changing
 * the final verification result or proof status.
 */

export type AlgorithmLifecycleStage = "pending" | "stable" | "deprecated" | "unsupported";

/**
 * Supported hash algorithms and their lifecycle status.
 * This registry is deterministic, bounded, and observable.
 *
 * - `pending`: Algorithm is planned but not yet recommended for new proofs.
 *              Existing proofs using it are still valid.
 * - `stable`: Algorithm is current and recommended for new proofs.
 * - `deprecated`: Algorithm is still supported but should not be used
 *                 for new proofs; existing proofs remain valid.
 * - `unsupported`: Algorithm cannot be verified; proofs using it are invalid.
 */
export const HASH_ALGORITHM_REGISTRY: Record<string, AlgorithmLifecycleStage> = {
  // SHA-256 is the current standard
  "sha256": "stable",

  // HMAC-SHA256 for signature verification
  "hmac-sha256": "stable",

  // Blake3 is pending adoption
  "blake3": "pending",

  // SHA-1 is deprecated (cryptographically weak)
  "sha1": "deprecated",

  // MD5 is unsupported (cryptographically broken)
  "md5": "unsupported",

  // Legacy/unknown algorithms default to unsupported
};

/**
 * Guidance messages for algorithm lifecycle transitions.
 * Used to generate helpful messages when algorithms need attention.
 */
export const ALGORITHM_MIGRATION_GUIDANCE: Record<
  AlgorithmLifecycleStage,
  string
> = {
  pending: "This algorithm is pending support. Existing proofs remain valid, but new proofs should use a stable algorithm.",
  stable: "This algorithm is currently supported.",
  deprecated: "This algorithm is deprecated. Existing proofs remain valid, but new proofs should use a stable algorithm.",
  unsupported: "This algorithm is not supported. This proof cannot be verified. Contact the issuer for reissuance.",
};

/**
 * Extract the algorithm identifier from a prefixed hash string.
 *
 * Hash strings are formatted as `{algorithm}:{hash}`, e.g.:
 * - `sha256:abc123def456`
 * - `hmac-sha256:xyz789`
 *
 * Returns the algorithm name in lowercase, or null if the format is invalid.
 */
export function extractAlgorithmId(hash: string | null | undefined): string | null {
  if (!hash || typeof hash !== "string") {
    return null;
  }

  const match = hash.match(/^([a-z0-9-]+):/i);
  if (!match) {
    return null;
  }

  return match[1].toLowerCase();
}

/**
 * Classify a hash algorithm by its lifecycle stage.
 * Returns the stage from the registry, or "unsupported" for unknown algorithms.
 *
 * This function is deterministic and bounded — always returns a valid stage.
 */
export function classifyAlgorithmLifecycle(
  algorithmId: string | null | undefined
): AlgorithmLifecycleStage {
  if (!algorithmId || typeof algorithmId !== "string") {
    return "unsupported";
  }

  const normalized = algorithmId.toLowerCase().trim();
  return HASH_ALGORITHM_REGISTRY[normalized] ?? "unsupported";
}

/**
 * Determine if an algorithm stage is compatible (can be verified).
 * Compatible stages are: stable, deprecated, and pending.
 * Unsupported algorithms are incompatible.
 */
export function isCompatibleAlgorithm(
  stage: AlgorithmLifecycleStage
): boolean {
  return stage !== "unsupported";
}

/**
 * Determine the severity level of an algorithm's lifecycle stage.
 * Used to decide the visual prominence of warnings.
 *
 * - `critical`: Algorithm is unsupported; proof cannot be verified
 * - `warning`: Algorithm is deprecated or pending
 * - `info`: Algorithm is stable (no warning needed)
 */
export type WarningLevel = "critical" | "warning" | "info";

export function getWarningLevel(stage: AlgorithmLifecycleStage): WarningLevel {
  switch (stage) {
    case "unsupported":
      return "critical";
    case "deprecated":
    case "pending":
      return "warning";
    case "stable":
      return "info";
  }
}

/**
 * Analyze a commitment hash (credential hash or signature) and return
 * lifecycle information. Preserves the original algorithm identifier
 * (never normalizes or upgrades it).
 */
export interface HashAlgorithmAnalysis {
  /** The raw algorithm identifier extracted from the hash (lowercase, preserved as-is) */
  algorithmId: string | null;
  /** The lifecycle stage of this algorithm */
  stage: AlgorithmLifecycleStage;
  /** Whether the algorithm can be verified */
  isCompatible: boolean;
  /** Visual warning level for the UI */
  warningLevel: WarningLevel;
  /** User-facing guidance message */
  guidance: string;
}

export function analyzeHashAlgorithm(
  hash: string | null | undefined
): HashAlgorithmAnalysis {
  const algorithmId = extractAlgorithmId(hash);
  const stage = classifyAlgorithmLifecycle(algorithmId);
  const isCompatible = isCompatibleAlgorithm(stage);
  const warningLevel = getWarningLevel(stage);
  const guidance = ALGORITHM_MIGRATION_GUIDANCE[stage];

  return {
    algorithmId,
    stage,
    isCompatible,
    warningLevel,
    guidance,
  };
}

/**
 * Analyze both the credential hash and signature hash from a proof.
 * Returns the most severe warning level among both hashes.
 */
export interface ProofHashAnalysis {
  credentialHash: HashAlgorithmAnalysis;
  signature: HashAlgorithmAnalysis;
  /** The most severe warning level encountered */
  overallWarningLevel: WarningLevel;
  /** Whether all hashes use compatible algorithms */
  allCompatible: boolean;
}

export function analyzeProofHashes(
  credentialHash: string | null | undefined,
  signature: string | null | undefined
): ProofHashAnalysis {
  const credential = analyzeHashAlgorithm(credentialHash);
  const sig = analyzeHashAlgorithm(signature);

  // Determine overall severity: critical > warning > info
  const levels: WarningLevel[] = [credential.warningLevel, sig.warningLevel];
  const overallWarningLevel = levels.includes("critical")
    ? "critical"
    : levels.includes("warning")
      ? "warning"
      : "info";

  const allCompatible = credential.isCompatible && sig.isCompatible;

  return {
    credentialHash: credential,
    signature: sig,
    overallWarningLevel,
    allCompatible,
  };
}
