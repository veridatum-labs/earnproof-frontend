/**
 * Hook for managing verification latency policy state
 * Handles fetching, dirty state, revision conflict, and concurrency
 */

import { useEffect, useState, useRef, useCallback } from "react";
import {
  fetchVerificationPolicy,
  updateVerificationPolicy,
  VerificationLatencyPolicy,
  UpdatePolicyRequest,
} from "../verification-latency-policy";

export type PolicyLoadState =
  | { type: "idle" }
  | { type: "loading" }
  | { type: "success"; data: VerificationLatencyPolicy }
  | { type: "error"; message: string }
  | { type: "unauthorized" };

export type PolicySaveState =
  | { type: "idle" }
  | { type: "saving" }
  | { type: "success" }
  | { type: "error"; message: string }
  | { type: "conflict"; latest: VerificationLatencyPolicy }
  | { type: "unauthorized" };

/**
 * Loads and manages verification policy with dirty state tracking
 */
export function useVerificationPolicy() {
  const [loadState, setLoadState] = useState<PolicyLoadState>({ type: "idle" });
  const [saveState, setSaveState] = useState<PolicySaveState>({ type: "idle" });
  const [isDirty, setIsDirty] = useState(false);
  const [edited, setEdited] = useState<Partial<UpdatePolicyRequest> | null>(null);

  const requestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Load policy
  const loadPolicy = useCallback(async () => {
    const currentRequestId = ++requestIdRef.current;
    setLoadState({ type: "loading" });

    abortControllerRef.current?.abort();
    abortControllerRef.current = new AbortController();

    try {
      const policy = await fetchVerificationPolicy(abortControllerRef.current.signal);

      // Discard stale response
      if (currentRequestId !== requestIdRef.current) return;

      setLoadState({ type: "success"; data: policy });
      setEdited(null);
      setIsDirty(false);
    } catch (error) {
      if (currentRequestId !== requestIdRef.current) return;

      const message =
        error instanceof Error ? error.message : "Failed to load policy";

      if (message.includes("401") || message.includes("403")) {
        setLoadState({ type: "unauthorized" });
      } else {
        setLoadState({ type: "error"; message });
      }
    }
  }, []);

  // Save policy with conflict handling
  const savePolicy = useCallback(
    async (updates: Partial<UpdatePolicyRequest>) => {
      if (loadState.type !== "success") return;

      setSaveState({ type: "saving" });

      try {
        const request: UpdatePolicyRequest = {
          maxAgeSeconds: edited?.maxAgeSeconds ?? updates.maxAgeSeconds ?? loadState.data.maxAgeSeconds,
          liveReadTimeoutMs: edited?.liveReadTimeoutMs ?? updates.liveReadTimeoutMs ?? loadState.data.liveReadTimeoutMs,
          sourceBudget: edited?.sourceBudget ?? updates.sourceBudget ?? loadState.data.sourceBudget,
          requestedAssuranceLevel: edited?.requestedAssuranceLevel ?? updates.requestedAssuranceLevel ?? loadState.data.requestedAssuranceLevel,
          fallback: edited?.fallback ?? updates.fallback ?? loadState.data.fallback,
          expectedVersion: loadState.data.policyVersion,
        };

        const updated = await updateVerificationPolicy(request);

        setLoadState({ type: "success"; data: updated });
        setSaveState({ type: "success" });
        setEdited(null);
        setIsDirty(false);

        // Clear success after 2 seconds
        setTimeout(() => setSaveState({ type: "idle" }), 2000);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to save policy";

        if (message.includes("409")) {
          // Conflict: fetch latest and show stale state
          try {
            const latest = await fetchVerificationPolicy();
            setSaveState({ type: "conflict"; latest });
          } catch {
            setSaveState({ type: "error"; message: "Policy changed; refresh and try again" });
          }
        } else if (message.includes("401") || message.includes("403")) {
          setSaveState({ type: "unauthorized" });
        } else {
          setSaveState({ type: "error"; message });
        }
      }
    },
    [loadState, edited]
  );

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // Initial load
  useEffect(() => {
    loadPolicy();
  }, [loadPolicy]);

  return {
    loadState,
    saveState,
    isDirty,
    edited,
    setEdited,
    loadPolicy,
    savePolicy,
    resetEdits: () => {
      setEdited(null);
      setIsDirty(false);
    },
  };
}
