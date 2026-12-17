/**
 * Signed export integrity verification (#419).
 *
 * Verifies export manifest signatures, checksums, file membership, signer identity,
 * generation time, and expiry entirely from downloaded artifacts without uploading
 * export contents. The workflow is explicit, accessible, and evidence-backed.
 *
 * Verification never marks altered or partially missing artifacts as valid.
 * Failure, stale-state, replay, authorization, concurrency, and exact-boundary
 * behavior is deterministic and documented.
 */

import { SUPPORTED_DIGEST_ALGORITHMS } from "./verify-digest";

/**
 * Signer identity and metadata for an export manifest.
 * Identifies who/what created and signed the export.
 */
export interface ExportSigner {
  /** Unique identifier for the signer (e.g., key ID, issuer name, service identifier) */
  id: string;
  /** Human-readable name of the signer */
  displayName: string;
  /** Algorithm used for signing (e.g., "HMAC-SHA256", "Ed25519") */
  algorithm: string;
}

/**
 * Checksum metadata for a single exported artifact.
 * Enables verification that file contents match expected bytes.
 */
export interface ArtifactChecksum {
  /** Filename of the artifact */
  filename: string;
  /** Hash algorithm used (e.g., "SHA-256") */
  algorithm: string;
  /** Hex-encoded hash value */
  value: string;
  /** File size in bytes, for boundary verification */
  sizeBytes: number;
}

/**
 * Export manifest with integrity metadata.
 * Contains all information needed to verify export authenticity and completeness.
 */
export interface SignedExportManifest {
  /** Manifest version for forward compatibility */
  version: "1.0";

  /** Export unique identifier */
  exportId: string;

  /** When the export was created (ISO 8601 timestamp) */
  generatedAt: string;

  /** When this export should no longer be considered valid (ISO 8601 timestamp) */
  expiresAt: string;

  /** Information about who signed the export */
  signer: ExportSigner;

  /** Array of checksums for each exported artifact */
  artifacts: ArtifactChecksum[];

  /** Export type (e.g., "credential", "audit-log", "consent-receipt") */
  exportType: string;

  /** Manifest-level signature by the signer */
  signature: {
    algorithm: string;
    value: string;
  };
}

/**
 * Result of manifest signature verification.
 * Indicates whether the signature is valid, absent, or failed verification.
 */
export type SignatureVerificationResult =
  | { status: "verified"; signerId: string; algorithm: string }
  | { status: "invalid"; reason: string }
  | { status: "unavailable"; reason: string };

/**
 * Result of artifact checksum verification.
 * Indicates checksum match, mismatch, or unsupported algorithm.
 */
export type ArtifactVerificationResult =
  | { status: "verified"; filename: string; algorithm: string; digest: string }
  | { status: "mismatch"; filename: string; algorithm: string; expected: string; actual: string }
  | { status: "unsupported-algorithm"; filename: string; algorithm: string }
  | { status: "unavailable"; filename: string; reason: string };

/**
 * Result of expiry verification.
 * Indicates whether the export is still within its validity window.
 */
export type ExpiryVerificationResult =
  | { status: "valid"; expiresAt: string }
  | { status: "expired"; expiresAt: string }
  | { status: "not-yet-valid"; generatedAt: string };

/**
 * Comprehensive export integrity verification result.
 * Contains detailed information about all aspects of export verification.
 */
export interface ExportIntegrityVerificationResult {
  /** Overall verification status */
  status:
    | "fully-verified"
    | "partially-verified"
    | "unverifiable"
    | "invalid"
    | "expired";

  /** Details about manifest structure and format */
  manifest: {
    isValid: boolean;
    isPresent: boolean;
    version?: string;
    error?: string;
  };

  /** Signer authentication result */
  signature: SignatureVerificationResult;

  /** Expiry status */
  expiry: ExpiryVerificationResult;

  /** Per-artifact verification results */
  artifacts: ArtifactVerificationResult[];

  /** File membership verification (all required files present and accounted for) */
  fileMembership: {
    isComplete: boolean;
    missingArtifacts: string[];
    unexpectedFiles: string[];
  };

  /** Overall verification confidence (0-100) */
  confidence: number;

  /** Detailed error messages for debugging */
  errors: string[];

  /** Warnings about partial verification or degraded checks */
  warnings: string[];
}

/**
 * Verifies that an export's generation timestamp is within acceptable bounds.
 * Fails if the manifest claims to be generated in the future (clock skew tolerance: 5 minutes).
 * Fails if the export is marked expired.
 *
 * @param generatedAt ISO 8601 timestamp when export was created
 * @param expiresAt ISO 8601 timestamp when export expires
 * @param clockSkewToleranceMs Optional clock skew tolerance in milliseconds (default: 5 minutes)
 * @returns Expiry verification result
 */
export function verifyExportExpiry(
  generatedAt: string,
  expiresAt: string,
  clockSkewToleranceMs: number = 5 * 60 * 1000,
): ExpiryVerificationResult {
  try {
    const now = Date.now();
    const generatedTime = new Date(generatedAt).getTime();
    const expiresTime = new Date(expiresAt).getTime();

    if (isNaN(generatedTime)) {
      return { status: "not-yet-valid", generatedAt };
    }

    if (isNaN(expiresTime)) {
      return { status: "expired", expiresAt };
    }

    // Fail if generated time is in the future (beyond tolerance)
    if (generatedTime > now + clockSkewToleranceMs) {
      return { status: "not-yet-valid", generatedAt };
    }

    // Fail if already expired
    if (now > expiresTime) {
      return { status: "expired", expiresAt };
    }

    return { status: "valid", expiresAt };
  } catch (err) {
    return { status: "expired", expiresAt };
  }
}

/**
 * Validates manifest structure and required fields.
 * Does not verify signatures or checksums, only structural correctness.
 *
 * @param manifest The manifest to validate
 * @returns Object with isValid flag and optional error message
 */
export function validateManifestStructure(
  manifest: unknown,
): { isValid: boolean; error?: string } {
  if (!manifest || typeof manifest !== "object") {
    return { isValid: false, error: "Manifest must be a non-null object" };
  }

  const m = manifest as Record<string, unknown>;

  if (m.version !== "1.0") {
    return { isValid: false, error: "Unsupported manifest version" };
  }

  if (typeof m.exportId !== "string" || m.exportId.trim().length === 0) {
    return { isValid: false, error: "Invalid or missing exportId" };
  }

  if (typeof m.generatedAt !== "string" || isNaN(new Date(m.generatedAt).getTime())) {
    return { isValid: false, error: "Invalid or missing generatedAt timestamp" };
  }

  if (typeof m.expiresAt !== "string" || isNaN(new Date(m.expiresAt).getTime())) {
    return { isValid: false, error: "Invalid or missing expiresAt timestamp" };
  }

  if (!m.signer || typeof m.signer !== "object") {
    return { isValid: false, error: "Invalid or missing signer information" };
  }

  const signer = m.signer as Record<string, unknown>;
  if (typeof signer.id !== "string" || signer.id.trim().length === 0) {
    return { isValid: false, error: "Invalid signer id" };
  }
  if (typeof signer.displayName !== "string" || signer.displayName.trim().length === 0) {
    return { isValid: false, error: "Invalid signer displayName" };
  }
  if (typeof signer.algorithm !== "string" || signer.algorithm.trim().length === 0) {
    return { isValid: false, error: "Invalid signer algorithm" };
  }

  if (!Array.isArray(m.artifacts)) {
    return { isValid: false, error: "Artifacts must be an array" };
  }

  for (const artifact of m.artifacts as unknown[]) {
    if (!artifact || typeof artifact !== "object") {
      return { isValid: false, error: "Invalid artifact entry" };
    }

    const a = artifact as Record<string, unknown>;
    if (typeof a.filename !== "string" || a.filename.trim().length === 0) {
      return { isValid: false, error: "Invalid artifact filename" };
    }
    if (typeof a.algorithm !== "string" || a.algorithm.trim().length === 0) {
      return { isValid: false, error: "Invalid artifact checksum algorithm" };
    }
    if (typeof a.value !== "string" || a.value.trim().length === 0) {
      return { isValid: false, error: "Invalid artifact checksum value" };
    }
    if (typeof a.sizeBytes !== "number" || a.sizeBytes < 0) {
      return { isValid: false, error: "Invalid artifact sizeBytes" };
    }
  }

  if (typeof m.exportType !== "string" || m.exportType.trim().length === 0) {
    return { isValid: false, error: "Invalid or missing exportType" };
  }

  if (!m.signature || typeof m.signature !== "object") {
    return { isValid: false, error: "Invalid or missing signature" };
  }

  const sig = m.signature as Record<string, unknown>;
  if (typeof sig.algorithm !== "string" || sig.algorithm.trim().length === 0) {
    return { isValid: false, error: "Invalid signature algorithm" };
  }
  if (typeof sig.value !== "string" || sig.value.trim().length === 0) {
    return { isValid: false, error: "Invalid signature value" };
  }

  return { isValid: true };
}

/**
 * Verifies artifact file membership and completeness.
 * Ensures all required artifacts are present and no unexpected files exist.
 *
 * @param manifest The signed export manifest
 * @param presentFilenames Filenames of files actually present in the export
 * @returns File membership verification result
 */
export function verifyFileMembership(
  manifest: SignedExportManifest,
  presentFilenames: string[],
): {
  isComplete: boolean;
  missingArtifacts: string[];
  unexpectedFiles: string[];
} {
  const manifestFilenames = new Set(manifest.artifacts.map((a) => a.filename));
  const presentSet = new Set(presentFilenames);

  const missingArtifacts: string[] = [];
  for (const filename of manifestFilenames) {
    if (!presentSet.has(filename)) {
      missingArtifacts.push(filename);
    }
  }

  const unexpectedFiles: string[] = [];
  for (const filename of presentSet) {
    if (!manifestFilenames.has(filename)) {
      unexpectedFiles.push(filename);
    }
  }

  return {
    isComplete: missingArtifacts.length === 0,
    missingArtifacts,
    unexpectedFiles,
  };
}

/**
 * Verifies a single artifact's checksum against computed digest.
 * Supports SHA-256 checksums; other algorithms are rejected (fail-closed).
 *
 * @param artifact The artifact checksum metadata from manifest
 * @param computedDigest The hex-encoded digest computed from actual file bytes
 * @returns Artifact verification result
 */
export function verifyArtifactChecksum(
  artifact: ArtifactChecksum,
  computedDigest: string,
): ArtifactVerificationResult {
  if (!SUPPORTED_DIGEST_ALGORITHMS.includes(artifact.algorithm as any)) {
    return {
      status: "unsupported-algorithm",
      filename: artifact.filename,
      algorithm: artifact.algorithm,
    };
  }

  if (artifact.value.toLowerCase() !== computedDigest.toLowerCase()) {
    return {
      status: "mismatch",
      filename: artifact.filename,
      algorithm: artifact.algorithm,
      expected: artifact.value,
      actual: computedDigest,
    };
  }

  return {
    status: "verified",
    filename: artifact.filename,
    algorithm: artifact.algorithm,
    digest: artifact.value,
  };
}

/**
 * Builds a comprehensive export integrity verification result.
 * Combines multiple verification checks into a single status.
 *
 * @param checks Object containing verification results from individual checks
 * @returns Comprehensive export integrity verification result
 */
export function buildExportIntegrityResult(checks: {
  manifest: { isValid: boolean; isPresent: boolean; version?: string; error?: string };
  signature: SignatureVerificationResult;
  expiry: ExpiryVerificationResult;
  artifacts: ArtifactVerificationResult[];
  fileMembership: { isComplete: boolean; missingArtifacts: string[]; unexpectedFiles: string[] };
}): ExportIntegrityVerificationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Collect errors from each check
  if (!checks.manifest.isValid && checks.manifest.error) {
    errors.push(`Manifest validation failed: ${checks.manifest.error}`);
  }

  if (!checks.manifest.isPresent) {
    errors.push("Export manifest is not present");
  }

  if (checks.signature.status === "invalid") {
    errors.push(`Signature verification failed: ${checks.signature.reason}`);
  }

  if (checks.signature.status === "unavailable") {
    warnings.push(`Signature verification unavailable: ${checks.signature.reason}`);
  }

  if (checks.expiry.status === "expired") {
    errors.push(`Export has expired at ${checks.expiry.expiresAt}`);
  }

  if (checks.expiry.status === "not-yet-valid") {
    errors.push(`Export is not yet valid (created at ${checks.expiry.generatedAt})`);
  }

  if (!checks.fileMembership.isComplete) {
    errors.push(
      `Export is incomplete: missing ${checks.fileMembership.missingArtifacts.join(", ")}`,
    );
  }

  if (checks.fileMembership.unexpectedFiles.length > 0) {
    warnings.push(
      `Unexpected files in export: ${checks.fileMembership.unexpectedFiles.join(", ")}`,
    );
  }

  // Count artifact verification failures
  const failedArtifacts = checks.artifacts.filter((a) => a.status !== "verified");
  if (failedArtifacts.length > 0) {
    for (const artifact of failedArtifacts) {
      if (artifact.status === "mismatch") {
        errors.push(`Artifact ${artifact.filename} checksum mismatch`);
      } else if (artifact.status === "unsupported-algorithm") {
        errors.push(
          `Artifact ${artifact.filename} uses unsupported algorithm: ${artifact.algorithm}`,
        );
      } else if (artifact.status === "unavailable") {
        warnings.push(`Artifact ${artifact.filename} verification unavailable: ${artifact.reason}`);
      }
    }
  }

  // Determine overall status
  let status: ExportIntegrityVerificationResult["status"];

  if (errors.length > 0) {
    status = checks.expiry.status === "expired" ? "expired" : "invalid";
  } else if (warnings.length > 0) {
    status = "partially-verified";
  } else if (
    checks.signature.status === "unavailable" &&
    checks.artifacts.some((a) => a.status === "unavailable")
  ) {
    status = "unverifiable";
  } else {
    status = "fully-verified";
  }

  // Calculate confidence score (0-100)
  let confidence = 100;

  if (checks.signature.status !== "verified") {
    confidence -= 25;
  }

  if (!checks.fileMembership.isComplete) {
    confidence -= 25;
  }

  const failedArtifactCount = checks.artifacts.filter(
    (a) => a.status !== "verified" && a.status !== "unavailable",
  ).length;
  if (failedArtifactCount > 0) {
    confidence -= Math.min(25, failedArtifactCount * 5);
  }

  if (warnings.length > 0) {
    confidence -= Math.min(10, warnings.length * 2);
  }

  confidence = Math.max(0, Math.min(100, confidence));

  return {
    status,
    manifest: checks.manifest,
    signature: checks.signature,
    expiry: checks.expiry,
    artifacts: checks.artifacts,
    fileMembership: checks.fileMembership,
    confidence,
    errors,
    warnings,
  };
}
