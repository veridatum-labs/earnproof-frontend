"use client";

import { useEffect, useState, useCallback } from "react";
import {
  getAuthenticators,
  revokeAuthenticator,
  updateAuthenticatorName,
  type AuthenticatorList,
  type AuthenticatorRecord,
  type AuthenticatorRevocationResult,
} from "@/lib/api/authenticators";
import { ApiError } from "@/lib/errors";

interface AuthenticatorInventoryProps {
  /**
   * Optional CSS class for styling the container
   */
  className?: string;
  /**
   * Callback when an authenticator is revoked successfully
   */
  onRevoked?: (authenticatorId: string) => void;
  /**
   * Callback when an error occurs during operations
   */
  onError?: (error: Error) => void;
}

interface OperationState {
  id: string;
  type: "revoke" | "rename" | "loading";
  inProgress: boolean;
  error?: string;
}

/**
 * Authenticator Inventory Viewer
 *
 * Displays registered authenticators with:
 * - Attestation trust status
 * - Creation and last-use metadata
 * - Backup eligibility
 * - Revocation controls (bounded, fail-closed)
 *
 * Security properties:
 * - Never displays secrets or raw attestation statements
 * - Stale revocation attempts fail closed (404 → error)
 * - Concurrency is bounded with operation state tracking
 * - Authorization failures (401, 403) bubble up
 */
export function AuthenticatorInventory({ className, onRevoked, onError }: AuthenticatorInventoryProps) {
  const [authenticators, setAuthenticators] = useState<AuthenticatorRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [operations, setOperations] = useState<Map<string, OperationState>>(new Map());

  const abortControllerRef = new AbortController();

  // Fetch authenticators on mount
  useEffect(() => {
    const controller = new AbortController();

    async function fetchAuthenticators() {
      setLoading(true);
      setError(null);

      try {
        const result = await getAuthenticators(controller.signal);
        setAuthenticators(result.authenticators);
      } catch (err) {
        const errorMessage =
          err instanceof ApiError
            ? `Failed to load authenticators: ${err.message}`
            : err instanceof Error
              ? err.message
              : "Unknown error loading authenticators";

        setError(errorMessage);
        onError?.(err instanceof Error ? err : new Error(errorMessage));
      } finally {
        setLoading(false);
      }
    }

    fetchAuthenticators();

    return () => {
      controller.abort();
    };
  }, [onError]);

  /**
   * Revoke an authenticator.
   *
   * Behavior:
   * - Marks the operation as in-progress
   * - Sends revocation request with idempotency guarantees
   * - 404 (stale state) or 403 (authorization) fail closed
   * - Updates local state only on success
   * - Calls onRevoked callback for external state management
   */
  const handleRevoke = useCallback(
    async (authenticatorId: string) => {
      const operationId = `revoke-${authenticatorId}`;

      // Mark operation as in-progress
      setOperations((prev) => {
        const next = new Map(prev);
        next.set(operationId, { id: authenticatorId, type: "revoke", inProgress: true });
        return next;
      });

      try {
        const result = await revokeAuthenticator(authenticatorId, abortControllerRef.signal);

        // Update local state: mark as revoked
        setAuthenticators((prev) =>
          prev.map((auth) =>
            auth.id === authenticatorId
              ? {
                  ...auth,
                  revocation: {
                    isRevoked: true,
                    revokedAt: result.revokedAt,
                  },
                }
              : auth,
          ),
        );

        // Clear operation state
        setOperations((prev) => {
          const next = new Map(prev);
          next.delete(operationId);
          return next;
        });

        // Call external callback
        onRevoked?.(authenticatorId);
      } catch (err) {
        const errorMessage =
          err instanceof ApiError
            ? `Revocation failed: ${err.message}`
            : err instanceof Error
              ? err.message
              : "Unknown error during revocation";

        // Mark operation with error
        setOperations((prev) => {
          const next = new Map(prev);
          next.set(operationId, {
            id: authenticatorId,
            type: "revoke",
            inProgress: false,
            error: errorMessage,
          });
          return next;
        });

        onError?.(err instanceof Error ? err : new Error(errorMessage));
      }
    },
    [onRevoked, onError],
  );

  /**
   * Rename an authenticator.
   *
   * Behavior:
   * - Validates name is non-empty
   * - Updates local state optimistically
   * - Reverts on server failure
   */
  const handleRename = useCallback(
    async (authenticatorId: string, newName: string) => {
      if (!newName.trim()) {
        onError?.(new Error("Authenticator name cannot be empty"));
        return;
      }

      const operationId = `rename-${authenticatorId}`;
      const originalAuth = authenticators.find((a) => a.id === authenticatorId);

      if (!originalAuth) return;

      // Optimistic update
      setAuthenticators((prev) =>
        prev.map((auth) => (auth.id === authenticatorId ? { ...auth, name: newName.trim() } : auth)),
      );

      setOperations((prev) => {
        const next = new Map(prev);
        next.set(operationId, { id: authenticatorId, type: "rename", inProgress: true });
        return next;
      });

      try {
        await updateAuthenticatorName(authenticatorId, newName, abortControllerRef.signal);

        // Clear operation state
        setOperations((prev) => {
          const next = new Map(prev);
          next.delete(operationId);
          return next;
        });
      } catch (err) {
        // Revert optimistic update
        setAuthenticators((prev) =>
          prev.map((auth) => (auth.id === authenticatorId ? { ...auth, name: originalAuth.name } : auth)),
        );

        const errorMessage =
          err instanceof ApiError
            ? `Rename failed: ${err.message}`
            : err instanceof Error
              ? err.message
              : "Unknown error during rename";

        setOperations((prev) => {
          const next = new Map(prev);
          next.set(operationId, {
            id: authenticatorId,
            type: "rename",
            inProgress: false,
            error: errorMessage,
          });
          return next;
        });

        onError?.(err instanceof Error ? err : new Error(errorMessage));
      }
    },
    [authenticators, onError],
  );

  const getOperationState = (authenticatorId: string, type: string): OperationState | undefined => {
    return operations.get(`${type}-${authenticatorId}`);
  };

  if (loading) {
    return (
      <div className={className}>
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="rounded-lg border border-white/10 bg-white/[0.04] p-4 animate-pulse">
              <div className="h-6 w-32 rounded bg-white/10" />
              <div className="mt-2 h-4 w-24 rounded bg-white/10" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={className}>
        <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-4 text-red-200">{error}</div>
      </div>
    );
  }

  if (authenticators.length === 0) {
    return (
      <div className={className}>
        <div className="rounded-lg border border-white/10 bg-white/[0.04] p-6 text-center">
          <p className="text-white/60">No authenticators registered</p>
          <p className="mt-2 text-sm text-white/40">Register a passkey or security key to get started</p>
        </div>
      </div>
    );
  }

  return (
    <div className={className}>
      <div className="space-y-4">
        {authenticators.map((authenticator) => {
          const revokeOp = getOperationState(authenticator.id, "revoke");
          const renameOp = getOperationState(authenticator.id, "rename");

          return (
            <div
              key={authenticator.id}
              className="rounded-lg border border-white/10 bg-white/[0.04] p-4"
              role="region"
              aria-label={`Authenticator: ${authenticator.name}`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <h3 className="font-semibold text-white">{authenticator.name}</h3>

                  {/* Type badge */}
                  <div className="mt-2 flex items-center gap-2">
                    <span className="text-xs rounded-full bg-blue-500/20 px-2 py-1 text-blue-200">
                      {authenticator.type.replace("_", " ")}
                    </span>
                  </div>

                  {/* Trust and status */}
                  <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                    {/* Attestation Trust */}
                    <div>
                      <p className="text-white/60">Attestation</p>
                      <p
                        className={`text-xs font-medium ${
                          authenticator.attestationTrust === "TRUSTED"
                            ? "text-green-200"
                            : authenticator.attestationTrust === "REVOKED"
                              ? "text-red-200"
                              : "text-yellow-200"
                        }`}
                      >
                        {authenticator.attestationTrust}
                      </p>
                    </div>

                    {/* Backup Eligibility */}
                    <div>
                      <p className="text-white/60">Backup</p>
                      <p
                        className={`text-xs font-medium ${
                          authenticator.backupEligibility === "AVAILABLE"
                            ? "text-green-200"
                            : "text-yellow-200"
                        }`}
                      >
                        {authenticator.backupEligibility}
                      </p>
                    </div>

                    {/* Created at */}
                    <div>
                      <p className="text-white/60">Created</p>
                      <p className="text-xs">
                        {new Date(authenticator.usage.createdAt).toLocaleDateString()}
                      </p>
                    </div>

                    {/* Last used */}
                    <div>
                      <p className="text-white/60">Last Used</p>
                      <p className="text-xs">
                        {authenticator.usage.lastUsedAt
                          ? new Date(authenticator.usage.lastUsedAt).toLocaleDateString()
                          : "Never"}
                      </p>
                    </div>
                  </div>

                  {/* Usage count */}
                  <p className="mt-2 text-xs text-white/40">
                    Used {authenticator.usage.usageCount} time{authenticator.usage.usageCount !== 1 ? "s" : ""}
                  </p>

                  {/* Revocation status */}
                  {authenticator.revocation.isRevoked && (
                    <div className="mt-3 rounded-sm bg-red-500/10 p-2">
                      <p className="text-xs text-red-200">
                        Revoked {new Date(authenticator.revocation.revokedAt!).toLocaleDateString()}
                      </p>
                      {authenticator.revocation.revocationReason && (
                        <p className="text-xs text-red-100/60">{authenticator.revocation.revocationReason}</p>
                      )}
                    </div>
                  )}

                  {/* Error state */}
                  {revokeOp?.error && (
                    <div className="mt-2 rounded-sm bg-red-500/10 p-2">
                      <p className="text-xs text-red-200">{revokeOp.error}</p>
                    </div>
                  )}
                  {renameOp?.error && (
                    <div className="mt-2 rounded-sm bg-red-500/10 p-2">
                      <p className="text-xs text-red-200">{renameOp.error}</p>
                    </div>
                  )}
                </div>

                {/* Actions */}
                {!authenticator.revocation.isRevoked && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleRevoke(authenticator.id)}
                      disabled={revokeOp?.inProgress || renameOp?.inProgress}
                      className="rounded bg-red-600/20 px-3 py-1 text-sm text-red-200 hover:bg-red-600/30 disabled:opacity-50"
                      aria-busy={revokeOp?.inProgress}
                    >
                      {revokeOp?.inProgress ? "Revoking..." : "Revoke"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
