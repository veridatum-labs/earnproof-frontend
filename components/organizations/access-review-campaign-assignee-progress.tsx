"use client";

import { type CampaignAssignee } from "@/lib/api/organization-access-review-campaigns";

export function AccessReviewCampaignAssigneeProgress({
  assignees,
  campaignId,
  campaignStatus,
  organizationId,
  token,
}: {
  assignees: CampaignAssignee[];
  campaignId: string;
  campaignStatus: string;
  organizationId: string;
  token: string;
}) {
  const completed = assignees.filter((a) => a.status === "COMPLETED").length;
  const inProgress = assignees.filter((a) => a.status === "IN_PROGRESS").length;
  const pending = assignees.filter((a) => a.status === "PENDING").length;
  const skipped = assignees.filter((a) => a.status === "SKIPPED").length;

  const completionPercentage =
    assignees.length > 0 ? Math.round((completed / assignees.length) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Progress Overview */}
      <div className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
        <h3 className="text-lg font-semibold text-white mb-4">Review Progress</h3>

        <div className="space-y-4">
          {/* Progress Bar */}
          <div>
            <div className="flex justify-between mb-2">
              <span className="text-sm text-slate-300">Overall Completion</span>
              <span className="text-sm font-semibold text-white">{completionPercentage}%</span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-cyan-300 transition-all duration-300"
                style={{ width: `${completionPercentage}%` }}
              />
            </div>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded border border-green-300/30 bg-green-300/10 p-3">
              <p className="text-xs text-green-400">Completed</p>
              <p className="mt-2 text-2xl font-bold text-green-200">{completed}</p>
            </div>

            <div className="rounded border border-cyan-300/30 bg-cyan-300/10 p-3">
              <p className="text-xs text-cyan-400">In Progress</p>
              <p className="mt-2 text-2xl font-bold text-cyan-200">{inProgress}</p>
            </div>

            <div className="rounded border border-amber-300/30 bg-amber-300/10 p-3">
              <p className="text-xs text-amber-400">Pending</p>
              <p className="mt-2 text-2xl font-bold text-amber-200">{pending}</p>
            </div>

            <div className="rounded border border-slate-300/30 bg-slate-300/10 p-3">
              <p className="text-xs text-slate-400">Skipped</p>
              <p className="mt-2 text-2xl font-bold text-slate-200">{skipped}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Assignee List */}
      <div className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
        <h3 className="text-lg font-semibold text-white mb-4">Assigned Reviewers</h3>

        {assignees.length === 0 ? (
          <p className="text-sm text-slate-400">No reviewers assigned to this campaign.</p>
        ) : (
          <div className="space-y-3">
            {assignees.map((assignee) => (
              <div
                key={assignee.id}
                className="flex items-center justify-between p-3 rounded border border-white/10 bg-white/5"
              >
                <div className="flex-1 min-w-0">
                  <p className="font-mono text-sm text-slate-200 truncate">
                    {assignee.walletAddress}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {assignee.completedAt
                      ? `Completed ${new Date(assignee.completedAt).toLocaleString()}`
                      : `Status: ${assignee.status}`}
                  </p>
                </div>

                <div className="ml-4 flex-shrink-0">
                  <span
                    className={`text-xs font-semibold px-3 py-1 rounded whitespace-nowrap ${
                      assignee.status === "COMPLETED"
                        ? "bg-green-300/20 text-green-200"
                        : assignee.status === "IN_PROGRESS"
                          ? "bg-cyan-300/20 text-cyan-200"
                          : assignee.status === "PENDING"
                            ? "bg-amber-300/20 text-amber-200"
                            : "bg-slate-300/20 text-slate-200"
                    }`}
                  >
                    {assignee.status === "COMPLETED"
                      ? "✓ Completed"
                      : assignee.status === "IN_PROGRESS"
                        ? "○ In Progress"
                        : assignee.status === "PENDING"
                          ? "⟳ Pending"
                          : "⊗ Skipped"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Reminders & Actions */}
      {campaignStatus === "ACTIVE" && pending > 0 && (
        <div className="rounded-lg border border-cyan-300/30 bg-cyan-300/10 p-6">
          <h3 className="text-lg font-semibold text-cyan-100 mb-3">Pending Reviews</h3>
          <p className="text-sm text-cyan-200 mb-4">
            {pending} reviewer{pending !== 1 ? "s" : ""} have not yet completed their review.
          </p>
          <p className="text-xs text-cyan-300">
            Consider sending reminders to reviewers who haven't started or completed their
            reviews yet.
          </p>
        </div>
      )}

      {campaignStatus === "COMPLETED" && (
        <div className="rounded-lg border border-green-300/30 bg-green-300/10 p-6">
          <h3 className="text-lg font-semibold text-green-100 mb-3">Campaign Complete</h3>
          <p className="text-sm text-green-200">
            All reviews have been submitted and compiled. View the summary tab for final
            results.
          </p>
        </div>
      )}
    </div>
  );
}
