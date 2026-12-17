"use client";

import { type CampaignCompletionSummary } from "@/lib/api/organization-access-review-campaigns";

export function AccessReviewCampaignCompletionSummary({
  summary,
}: {
  summary: CampaignCompletionSummary;
}) {
  const totalDecisions =
    summary.approvedItems + summary.rejectedItems + summary.abstainedItems;
  const reviewerCompletionRate =
    summary.totalReviewers > 0
      ? Math.round((summary.completedReviewers / summary.totalReviewers) * 100)
      : 0;
  const itemApprovalRate =
    totalDecisions > 0 ? Math.round((summary.approvedItems / totalDecisions) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Completion Status */}
      <div className="rounded-lg border border-green-300/30 bg-green-300/10 p-6">
        <h3 className="text-lg font-semibold text-green-100 mb-2">Campaign Completed</h3>
        <p className="text-sm text-green-200">
          Completed on {new Date(summary.completedAt).toLocaleString()}
        </p>
      </div>

      {/* Key Metrics */}
      <div className="grid gap-4 sm:grid-cols-2">
        {/* Reviewer Completion */}
        <div className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
          <h4 className="text-base font-semibold text-white mb-4">Reviewer Participation</h4>

          <div className="mb-4">
            <div className="flex justify-between mb-2">
              <span className="text-sm text-slate-300">Completion Rate</span>
              <span className="text-sm font-semibold text-white">{reviewerCompletionRate}%</span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-cyan-300"
                style={{ width: `${reviewerCompletionRate}%` }}
              />
            </div>
          </div>

          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-400">Total Reviewers</span>
              <span className="text-white font-semibold">{summary.totalReviewers}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Completed</span>
              <span className="text-green-300 font-semibold">{summary.completedReviewers}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Pending</span>
              <span className="text-amber-300 font-semibold">
                {summary.totalReviewers - summary.completedReviewers}
              </span>
            </div>
          </div>
        </div>

        {/* Access Decisions */}
        <div className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
          <h4 className="text-base font-semibold text-white mb-4">Access Decisions</h4>

          <div className="mb-4">
            <div className="flex justify-between mb-2">
              <span className="text-sm text-slate-300">Approval Rate</span>
              <span className="text-sm font-semibold text-white">{itemApprovalRate}%</span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-green-400 to-green-300"
                style={{ width: `${itemApprovalRate}%` }}
              />
            </div>
          </div>

          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-400">Total Items</span>
              <span className="text-white font-semibold">{summary.totalItems}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Approved</span>
              <span className="text-green-300 font-semibold">{summary.approvedItems}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Rejected</span>
              <span className="text-rose-300 font-semibold">{summary.rejectedItems}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Abstained</span>
              <span className="text-slate-400 font-semibold">{summary.abstainedItems}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Summary Overview */}
      <div className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
        <h3 className="text-lg font-semibold text-white mb-4">Campaign Overview</h3>

        <div className="grid gap-6 sm:grid-cols-3">
          <div className="border-l-2 border-cyan-400 pl-4">
            <p className="text-xs text-slate-400">Total Review Items</p>
            <p className="mt-2 text-3xl font-bold text-cyan-300">{summary.totalItems}</p>
          </div>

          <div className="border-l-2 border-green-400 pl-4">
            <p className="text-xs text-slate-400">Certifications Complete</p>
            <p className="mt-2 text-3xl font-bold text-green-300">{totalDecisions}</p>
            <p className="mt-1 text-xs text-slate-400">
              {totalDecisions === summary.totalItems
                ? "All items reviewed"
                : `${summary.totalItems - totalDecisions} pending`}
            </p>
          </div>

          <div className="border-l-2 border-purple-400 pl-4">
            <p className="text-xs text-slate-400">Reviewers Engaged</p>
            <p className="mt-2 text-3xl font-bold text-purple-300">
              {summary.completedReviewers}/{summary.totalReviewers}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {reviewerCompletionRate}% participation rate
            </p>
          </div>
        </div>
      </div>

      {/* Recommendations */}
      <div className="rounded-lg border border-blue-300/30 bg-blue-300/10 p-6">
        <h3 className="text-base font-semibold text-blue-100 mb-3">Next Steps</h3>
        <ul className="space-y-2 text-sm text-blue-200">
          <li>✓ Review all certifications and decisions</li>
          <li>✓ Archive or export campaign records</li>
          <li>✓ Plan next access review cycle</li>
          <li>
            ✓ Follow up on rejected or abstained items with reviewers
          </li>
        </ul>
      </div>
    </div>
  );
}
