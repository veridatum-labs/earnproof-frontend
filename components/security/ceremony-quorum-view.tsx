"use client";

import type { Quorum } from "@/lib/api/key-ceremony";

interface CeremonyQuorumViewProps {
  quorum: Quorum;
}

/**
 * Displays quorum status and requirements.
 *
 * Critical display logic:
 * - Marks quorum as not met when less than required participants
 * - Shows completion percentage
 * - Displays role-based breakdown
 * - Emphasizes when quorum is not met (critical for key ceremony safety)
 */
export function CeremonyQuorumView({ quorum }: CeremonyQuorumViewProps) {
  const quorumRatio = `${quorum.byRole.OPERATOR + quorum.byRole.WITNESS + quorum.byRole.APPROVER + quorum.byRole.COORDINATOR}/${quorum.required}`;

  return (
    <div className="space-y-4">
      {/* Quorum Status Card */}
      <div
        className={`rounded-lg border p-4 ${
          quorum.met
            ? "border-green-500/30 bg-green-500/5"
            : "border-red-500/30 bg-red-500/5"
        }`}
      >
        <div className="flex items-center justify-between">
          <div>
            <h4 className="font-semibold text-white">Quorum Status</h4>
            <p
              className={`mt-1 text-sm ${
                quorum.met ? "text-green-300" : "text-red-300"
              }`}
            >
              {quorum.met
                ? "✓ Quorum has been met"
                : "✗ Quorum has not been met"}
            </p>
          </div>
          <div className="text-right">
            <div className="text-2xl font-bold text-white">{quorumRatio}</div>
            <div className="text-xs text-slate-400">participants</div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-black/20">
          <div
            className={`h-full transition-all ${
              quorum.met ? "bg-green-400" : "bg-red-400"
            }`}
            style={{ width: `${quorum.completionPercentage}%` }}
          />
        </div>
        <div className="mt-2 text-xs text-slate-400">
          {quorum.completionPercentage}% complete
        </div>
      </div>

      {/* Role Breakdown */}
      <div>
        <h4 className="font-semibold text-white">Participation by Role</h4>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {[
            { role: "Operators", count: quorum.byRole.OPERATOR, required: 1 },
            { role: "Witnesses", count: quorum.byRole.WITNESS, required: 1 },
            { role: "Approvers", count: quorum.byRole.APPROVER, required: 1 },
            {
              role: "Coordinators",
              count: quorum.byRole.COORDINATOR,
              required: 0,
            },
          ].map(({ role, count, required }) => (
            <div
              key={role}
              className="rounded-lg border border-white/5 bg-white/[0.02] p-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-300">{role}</span>
                <span
                  className={`inline-block rounded-full px-2 py-1 text-xs font-medium ${
                    count > 0
                      ? "bg-green-500/20 text-green-300"
                      : "bg-gray-500/20 text-gray-300"
                  }`}
                >
                  {count}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Warning if Quorum Not Met */}
      {!quorum.met && (
        <div className="rounded-lg border border-yellow-500/30 bg-yellow-500/5 p-4">
          <div className="flex gap-2">
            <div className="flex-shrink-0 text-yellow-400">
              <svg
                className="h-5 w-5"
                fill="currentColor"
                viewBox="0 0 20 20"
              >
                <path
                  fillRule="evenodd"
                  d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
                  clipRule="evenodd"
                />
              </svg>
            </div>
            <div>
              <h4 className="font-semibold text-yellow-300">Quorum Not Met</h4>
              <p className="mt-1 text-sm text-yellow-200">
                This ceremony has not met the required quorum. All required
                participants must complete their participation before the
                ceremony can be considered valid.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Info if Quorum Met */}
      {quorum.met && (
        <div className="rounded-lg border border-green-500/30 bg-green-500/5 p-4">
          <div className="flex gap-2">
            <div className="flex-shrink-0 text-green-400">
              <svg
                className="h-5 w-5"
                fill="currentColor"
                viewBox="0 0 20 20"
              >
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                  clipRule="evenodd"
                />
              </svg>
            </div>
            <div>
              <h4 className="font-semibold text-green-300">Quorum Met</h4>
              <p className="mt-1 text-sm text-green-200">
                All required participants have completed their participation.
                This ceremony is valid and quorum requirements are satisfied.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
