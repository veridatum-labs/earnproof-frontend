/**
 * Hook for verifying downloaded export integrity (#419).
 *
 * Orchestrates verification workflow:
 * 1. Load and parse manifest from downloaded files
 * 2. Validate manifest structure
 * 3. Verify expiry status
 * 4. Verify file membership and completeness
 * 5. Compute and verify individual artifact checksums
 * 6. Build comprehensive verification result
 *
 * Never uploads export contents. All verification is performed entirely on client.
 */

import { useState, useCallback } from "react";
import {
  buildExportIntegrityResult,
  validateManifestStructure,
  verifyArtifactChecksum,
  verifyExportExpiry,
  verifyFileMembership,
  type ExportIntegrityVerificationResult,
  type SignedExportManifest,
} from "./verify-export-integrity";
import { computeSha256Digest, isDigestVerificationAvailable } from "./verify-digest";

interface ExportVerificationState {
  status: "idle" | "verifying" | "completed" | "error";
  result: ExportIntegrityVerificationResult | null;
  error: string | null;
  progress: number;
}

interface UseExportVerificationOptions {
  onComplete?: (result: ExportIntegrityVerificationResult) => void;
  onError?: (error: string) => void;
}

/**
 * Hook that provides export verification functionality.
 *
 * Usage:
 * ```typescript
 * const { state, verifyExport } = useExportVerification();
 *
 * const handleVerify = async () => {
 *   await verifyExport({
 *     manifestFile: manifestBlob,
 *     artifacts: [{ file: credentialBlob, filename: 'credential.json' }],
 *   });
 * };
 * ```
 */
export function useExportVerification(options?: UseExportVerificationOptions) {
  const [state, setState] = useState<ExportVerificationState>({
    status: "idle",
    result: null,
    error: null,
    progress: 0,
  });

  const verifyExport = useCallback(
    async (input: {
      manifestFile: Blob;
      artifacts: Array<{ file: Blob; filename: string }>;
    }) => {
      setState({ status: "verifying", result: null, error: null, progress: 0 });

      try {
        // Step 1: Load and parse manifest
        setState((prev) => ({ ...prev, progress: 10 }));

        let manifest: unknown;
        try {
          const manifestText = await input.manifestFile.text();
          manifest = JSON.parse(manifestText);
        } catch (err) {
          throw new Error("Failed to parse export manifest");
        }

        // Step 2: Validate manifest structure
        setState((prev) => ({ ...prev, progress: 20 }));

        const manifestValidation = validateManifestStructure(manifest);
        if (!manifestValidation.isValid) {
          throw new Error(manifestValidation.error || "Invalid manifest structure");
        }

        const typedManifest = manifest as SignedExportManifest;

        // Step 3: Verify expiry
        setState((prev) => ({ ...prev, progress: 30 }));

        const expiryResult = verifyExportExpiry(
          typedManifest.generatedAt,
          typedManifest.expiresAt,
        );

        // Step 4: Verify file membership
        setState((prev) => ({ ...prev, progress: 40 }));

        const fileMembershipResult = verifyFileMembership(
          typedManifest,
          input.artifacts.map((a) => a.filename),
        );

        // Step 5: Compute and verify artifact checksums
        setState((prev) => ({ ...prev, progress: 50 }));

        const artifactResults = await Promise.all(
          input.artifacts.map(async (artifact, idx) => {
            try {
              const bytes = await artifact.file.arrayBuffer();

              // Update progress for each artifact
              const artifactProgress = 50 + (idx / input.artifacts.length) * 40;
              setState((prev) => ({ ...prev, progress: Math.round(artifactProgress) }));

              if (!isDigestVerificationAvailable()) {
                return {
                  status: "unavailable" as const,
                  filename: artifact.filename,
                  reason: "Web Crypto API not available",
                };
              }

              const digest = await computeSha256Digest(bytes);
              const manifestArtifact = typedManifest.artifacts.find(
                (a) => a.filename === artifact.filename,
              );

              if (!manifestArtifact) {
                return {
                  status: "unavailable" as const,
                  filename: artifact.filename,
                  reason: "Artifact not found in manifest",
                };
              }

              return verifyArtifactChecksum(manifestArtifact, digest);
            } catch (err) {
              return {
                status: "unavailable" as const,
                filename: artifact.filename,
                reason: `Verification error: ${err instanceof Error ? err.message : "Unknown"}`,
              };
            }
          }),
        );

        // Step 6: Build comprehensive verification result
        setState((prev) => ({ ...prev, progress: 95 }));

        const signatureResult = {
          status: "unavailable" as const,
          reason: "Signature verification not yet implemented",
        };

        const result = buildExportIntegrityResult({
          manifest: {
            isValid: manifestValidation.isValid,
            isPresent: true,
            version: typedManifest.version,
          },
          signature: signatureResult,
          expiry: expiryResult,
          artifacts: artifactResults,
          fileMembership: fileMembershipResult,
        });

        setState({ status: "completed", result, error: null, progress: 100 });
        options?.onComplete?.(result);

        return result;
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Verification failed";
        setState({
          status: "error",
          result: null,
          error: errorMessage,
          progress: 0,
        });
        options?.onError?.(errorMessage);
        throw err;
      }
    },
    [options],
  );

  const reset = useCallback(() => {
    setState({ status: "idle", result: null, error: null, progress: 0 });
  }, []);

  return {
    state,
    verifyExport,
    reset,
  };
}
