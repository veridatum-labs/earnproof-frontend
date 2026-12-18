"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useOrganizationContext } from "@/lib/organization-context";
import { useAuthSession } from "@/lib/auth";
import {
  getKeyCeremonyEvidence,
  formatCeremonyStatus,
  formatParticipantRole,
  formatParticipationStatus,
  formatHardwareType,
  formatHardwareType as formatHardwareTypeForDisplay,
  getStatusColor,
  getParticipationStatusColor,
  type KeyCeremonyEvidence,
} from "@/lib/api/key-ceremony";
import { CeremonyParticipantsView } from "./ceremony-participants-view";
import { CeremonyQuorumView } from "./ceremony-quorum-view";
import { CeremonyKeysView } from "./ceremony-keys-view";
import { CeremonyTranscriptView } from "./ceremony-transcript-view";
import { CeremonyVerificationView } from "./ceremony-verification-view";

interface KeyCeremonyViewerProps {
  ceremonyId: string;
}

/**
 * Key Ceremony Evidence Viewer component.
 *
 * Displays cryptographic key ceremony evidence including:
 * - Ceremony participants, roles, and quorum status
 * - Hardware attestations for participant devices
 * - Generated public keys (never private key material)
 * - Transcript digest (hash only, not full events)
 * - Independent third-party verification evidence
 *
 * Critical guarantees:
 * - Private key material is never accepted or displayed
 * - Incomplete quorum ceremonies never appear valid
 * - All authorization checks required
 * - Failure, stale state, and boundary conditions are handled deterministically
 */
export function KeyCeremonyViewer({ ceremonyId }: KeyCeremonyViewerProps) {
  const { user, token } = useAuthSession();
  const { organization } = useOrganizationContext();

  const [ceremony, setCeremony] = useState<KeyCeremonyEvidence | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    new Set(["participants", "quorum", "keys", "verification"])
  );
  const abortControllerRef = useRef<AbortController | null>(null);

  // Load ceremony evidence on mount
  const loadCeremony = useCallback(async () => {
    if (!organization || !token || !user) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const data = await getKeyCeremonyEvidence(
        token,
        organization.id,
        ceremonyId,
        controller.signal
      );

      if (controller.signal.aborted) {
        return;
      }

      setCeremony(data);
    } catch (err) {
      if (!controller.signal.aborted) {
        const message =
          err instanceof Error ? err.message : "Failed to load ceremony evidence";
        setError(message);
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [organization, token, user, ceremonyId]);

  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        void loadCeremony();
      }
    });

    return () => {
      active = false;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [loadCeremony]);

  // Check authorization
  const isAdmin = user?.role === "ADMIN" || user?.role === "ISSUER";
  if (!isAdmin) {
    return (
      <div className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
        <h2 className="text-xl font-semibold text-white">Access Denied</h2>
        <p className="mt-2 text-sm leading-6 text-slate-300">
          Only organization administrators can access key ceremony evidence.
        </p>
      </div>
    );
  }

  // Render loading state
  if (loading) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
          <div className="h-8 w-48 animate-pulse rounded bg-white/10" />
          <div className="mt-4 h-6 w-full animate-pulse rounded bg-white/10" />
          <div className="mt-2 h-6 w-3/4 animate-pulse rounded bg-white/10" />
        </div>
      </div>
    );
  }

  // Render error state
  if (error) {
    return (
      <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-5">
        <h2 className="text-lg font-semibold text-red-400">
          Unable to Load Ceremony Evidence
        </h2>
        <p className="mt-2 text-sm text-red-300">{error}</p>
        <button
          onClick={() => loadCeremony()}
          className="mt-4 inline-flex h-9 items-center justify-center rounded-md bg-red-500/20 px-3 text-xs font-medium text-red-200 transition hover:bg-red-500/30"
        >
          Try Again
        </button>
      </div>
    );
  }

  // Render no data state
  if (!ceremony) {
    return (
      <div className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
        <p className="text-sm text-slate-300">Ceremony evidence not found.</p>
      </div>
    );
  }

  const statusColor = getStatusColor(ceremony.status);
  const isCompleted = ceremony.status === "COMPLETED";
  const isFailed = ceremony.status === "FAILED";
  const hasQuorumIssue = !ceremony.quorum.met && isCompleted;

  const toggleSection = (section: string) => {
    const newSections = new Set(expandedSections);
    if (newSections.has(section)) {
      newSections.delete(section);
    } else {
      newSections.add(section);
    }
    setExpandedSections(newSections);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-white">{ceremony.name}</h2>
          <p className="mt-1 text-sm text-slate-400">
            {ceremony.ceremonyType} • {formatCeremonyStatus(ceremony.status)}
          </p>
        </div>
        <div
          className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium ${
            statusColor === "green"
              ? "bg-green-500/10 text-green-300"
              : statusColor === "red"
                ? "bg-red-500/10 text-red-300"
                : statusColor === "yellow"
                  ? "bg-yellow-500/10 text-yellow-300"
                  : "bg-blue-500/10 text-blue-300"
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              statusColor === "green"
                ? "bg-green-400"
                : statusColor === "red"
                  ? "bg-red-400"
                  : statusColor === "yellow"
                    ? "bg-yellow-400"
                    : "bg-blue-400"
            }`}
          />
          {formatCeremonyStatus(ceremony.status)}
        </div>
      </div>

      {/* Critical Warnings */}
      {hasQuorumIssue && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-4">
          <div className="flex gap-3">
            <div className="flex-shrink-0 text-red-400">
              <svg
                className="h-5 w-5"
                fill="currentColor"
                viewBox="0 0 20 20"
              >
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                  clipRule="evenodd"
                />
              </svg>
            </div>
            <div>
              <h3 className="font-semibold text-red-400">Invalid State</h3>
              <p className="mt-1 text-sm text-red-300">
                This ceremony is marked as completed but quorum has not been met. Private key material cannot be used in this state.
              </p>
            </div>
          </div>
        </div>
      )}

      {isFailed && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-4">
          <div className="flex gap-3">
            <div className="flex-shrink-0 text-red-400">
              <svg
                className="h-5 w-5"
                fill="currentColor"
                viewBox="0 0 20 20"
              >
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                  clipRule="evenodd"
                />
              </svg>
            </div>
            <div>
              <h3 className="font-semibold text-red-400">Ceremony Failed</h3>
              <p className="mt-1 text-sm text-red-300">
                This ceremony did not complete successfully. No keys were generated. See details below.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Timeline */}
      <div className="space-y-2 rounded-lg border border-white/10 bg-white/[0.04] p-4">
        <div className="text-sm font-medium text-white">Timeline</div>
        <div className="space-y-1 text-xs text-slate-400">
          <div>
            Scheduled: {new Date(ceremony.scheduledAt).toLocaleString()}
          </div>
          {ceremony.startedAt && (
            <div>
              Started: {new Date(ceremony.startedAt).toLocaleString()}
            </div>
          )}
          {ceremony.completedAt && (
            <div>
              Completed: {new Date(ceremony.completedAt).toLocaleString()}
            </div>
          )}
        </div>
      </div>

      {/* Participants Section */}
      <div className="rounded-lg border border-white/10 bg-white/[0.04]">
        <button
          onClick={() => toggleSection("participants")}
          className="flex w-full items-center justify-between p-4 hover:bg-white/5 transition"
        >
          <div className="flex items-center gap-2">
            <svg
              className={`h-5 w-5 transition-transform ${
                expandedSections.has("participants") ? "rotate-90" : ""
              }`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 5l7 7-7 7"
              />
            </svg>
            <h3 className="text-lg font-semibold text-white">
              Ceremony Participants
            </h3>
          </div>
          <span className="rounded-full bg-blue-500/20 px-2 py-1 text-xs text-blue-300">
            {ceremony.participants.length}
          </span>
        </button>

        {expandedSections.has("participants") && (
          <div className="border-t border-white/10 p-4">
            <CeremonyParticipantsView participants={ceremony.participants} />
          </div>
        )}
      </div>

      {/* Quorum Section */}
      <div className="rounded-lg border border-white/10 bg-white/[0.04]">
        <button
          onClick={() => toggleSection("quorum")}
          className="flex w-full items-center justify-between p-4 hover:bg-white/5 transition"
        >
          <div className="flex items-center gap-2">
            <svg
              className={`h-5 w-5 transition-transform ${
                expandedSections.has("quorum") ? "rotate-90" : ""
              }`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 5l7 7-7 7"
              />
            </svg>
            <h3 className="text-lg font-semibold text-white">Quorum Status</h3>
          </div>
          <span
            className={`rounded-full px-2 py-1 text-xs font-medium ${
              ceremony.quorum.met
                ? "bg-green-500/20 text-green-300"
                : "bg-red-500/20 text-red-300"
            }`}
          >
            {ceremony.quorum.met ? "Met" : "Not Met"}
          </span>
        </button>

        {expandedSections.has("quorum") && (
          <div className="border-t border-white/10 p-4">
            <CeremonyQuorumView quorum={ceremony.quorum} />
          </div>
        )}
      </div>

      {/* Generated Keys Section */}
      {ceremony.generatedPublicKeys.length > 0 && (
        <div className="rounded-lg border border-white/10 bg-white/[0.04]">
          <button
            onClick={() => toggleSection("keys")}
            className="flex w-full items-center justify-between p-4 hover:bg-white/5 transition"
          >
            <div className="flex items-center gap-2">
              <svg
                className={`h-5 w-5 transition-transform ${
                  expandedSections.has("keys") ? "rotate-90" : ""
                }`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 5l7 7-7 7"
                />
              </svg>
              <h3 className="text-lg font-semibold text-white">
                Generated Public Keys
              </h3>
            </div>
            <span className="rounded-full bg-green-500/20 px-2 py-1 text-xs text-green-300">
              {ceremony.generatedPublicKeys.length}
            </span>
          </button>

          {expandedSections.has("keys") && (
            <div className="border-t border-white/10 p-4">
              <CeremonyKeysView publicKeys={ceremony.generatedPublicKeys} />
            </div>
          )}
        </div>
      )}

      {/* Transcript Digest Section */}
      <div className="rounded-lg border border-white/10 bg-white/[0.04]">
        <button
          onClick={() => toggleSection("transcript")}
          className="flex w-full items-center justify-between p-4 hover:bg-white/5 transition"
        >
          <div className="flex items-center gap-2">
            <svg
              className={`h-5 w-5 transition-transform ${
                expandedSections.has("transcript") ? "rotate-90" : ""
              }`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 5l7 7-7 7"
              />
            </svg>
            <h3 className="text-lg font-semibold text-white">
              Ceremony Transcript Digest
            </h3>
          </div>
        </button>

        {expandedSections.has("transcript") && (
          <div className="border-t border-white/10 p-4">
            <CeremonyTranscriptView digest={ceremony.transcriptDigest} />
          </div>
        )}
      </div>

      {/* Verification Evidence Section */}
      {ceremony.verificationEvidence.length > 0 && (
        <div className="rounded-lg border border-white/10 bg-white/[0.04]">
          <button
            onClick={() => toggleSection("verification")}
            className="flex w-full items-center justify-between p-4 hover:bg-white/5 transition"
          >
            <div className="flex items-center gap-2">
              <svg
                className={`h-5 w-5 transition-transform ${
                  expandedSections.has("verification") ? "rotate-90" : ""
                }`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 5l7 7-7 7"
                />
              </svg>
              <h3 className="text-lg font-semibold text-white">
                Verification Evidence
              </h3>
            </div>
            <span className="rounded-full bg-blue-500/20 px-2 py-1 text-xs text-blue-300">
              {ceremony.verificationEvidence.length}
            </span>
          </button>

          {expandedSections.has("verification") && (
            <div className="border-t border-white/10 p-4">
              <CeremonyVerificationView
                evidence={ceremony.verificationEvidence}
              />
            </div>
          )}
        </div>
      )}

      {/* Notes */}
      {ceremony.notes && (
        <div className="rounded-lg border border-white/10 bg-white/[0.04] p-4">
          <h3 className="text-sm font-medium text-white">Notes</h3>
          <p className="mt-2 text-sm text-slate-300">{ceremony.notes}</p>
        </div>
      )}
    </div>
  );
}
