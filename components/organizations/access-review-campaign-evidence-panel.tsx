"use client";

import { type ReviewEvidence } from "@/lib/api/organization-access-review-campaigns";

export function AccessReviewCampaignEvidencePanel({
  evidence,
  campaignId,
  organizationId,
  token,
  isActive,
}: {
  evidence: ReviewEvidence;
  campaignId: string;
  organizationId: string;
  token: string;
  isActive: boolean;
}) {
  const hasChanges = evidence.changesSinceLastReview.length > 0;

  return (
    <div className="space-y-6">
      {/* Summary */}
      <div className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <p className="text-xs text-slate-400">Total Access Items</p>
            <p className="mt-2 text-2xl font-bold text-white">{evidence.items.length}</p>
          </div>

          <div>
            <p className="text-xs text-slate-400">Recent Changes</p>
            <p className="mt-2 text-2xl font-bold text-cyan-300">
              {evidence.changesSinceLastReview.length}
            </p>
          </div>

          {evidence.lastReviewedAt && (
            <>
              <div>
                <p className="text-xs text-slate-400">Last Reviewed</p>
                <p className="mt-2 text-sm text-slate-200">
                  {new Date(evidence.lastReviewedAt).toLocaleDateString()}
                </p>
              </div>

              <div>
                <p className="text-xs text-slate-400">Items Reviewed</p>
                <p className="mt-2 text-sm text-slate-200">
                  {evidence.items.filter((i) => i.grantedAt).length}
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Recent Changes Alert */}
      {hasChanges && (
        <div className="rounded-lg border border-cyan-300/30 bg-cyan-300/10 p-6">
          <h3 className="text-base font-semibold text-cyan-100 mb-3">Recent Access Changes</h3>
          <p className="text-sm text-cyan-200 mb-4">
            {evidence.changesSinceLastReview.length} new or modified access items require
            review.
          </p>
          <div className="space-y-2">
            {evidence.changesSinceLastReview.slice(0, 5).map((item) => (
              <div key={item.id} className="text-xs text-cyan-300">
                • {item.subjectLabel} ({item.scope})
              </div>
            ))}
            {evidence.changesSinceLastReview.length > 5 && (
              <div className="text-xs text-cyan-300">
                • and {evidence.changesSinceLastReview.length - 5} more...
              </div>
            )}
          </div>
        </div>
      )}

      {/* Access Items by Type */}
      <div className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
        <h3 className="text-lg font-semibold text-white mb-4">Access Items Under Review</h3>

        {evidence.items.length === 0 ? (
          <p className="text-sm text-slate-400">No access items to review.</p>
        ) : (
          <div className="space-y-6">
            {/* Group by type */}
            {["MEMBER_ACCESS", "API_KEYS", "SUPPORT_ACCESS"].map((type) => {
              const items = evidence.items.filter((i) => i.type === type);
              if (items.length === 0) return null;

              return (
                <div key={type}>
                  <h4 className="text-sm font-semibold text-slate-200 mb-3">
                    {type === "MEMBER_ACCESS"
                      ? "Member Roles & Access"
                      : type === "API_KEYS"
                        ? "API Keys & Tokens"
                        : "Support Access"}
                  </h4>

                  <div className="space-y-2">
                    {items.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 rounded border border-white/10 bg-white/[0.02] hover:bg-white/5 transition"
                      >
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div className="flex-1">
                            <p className="font-semibold text-sm text-white">
                              {item.subjectLabel}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-2 items-center">
                              <span className="text-xs bg-white/10 px-2 py-1 rounded text-slate-300">
                                {item.scope}
                              </span>
                              {item.grantedBy && (
                                <span className="text-xs text-slate-400">
                                  by {item.grantedBy}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex-shrink-0 text-right">
                            <p className="text-xs text-slate-400">Granted</p>
                            <p className="text-sm text-slate-300">
                              {new Date(item.grantedAt).toLocaleDateString()}
                            </p>
                          </div>
                        </div>

                        {isActive && (
                          <div className="mt-3 flex gap-2 justify-end">
                            <button
                              type="button"
                              className="px-3 py-1 rounded text-xs font-semibold bg-green-300/20 text-green-200 hover:bg-green-300/30"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="px-3 py-1 rounded text-xs font-semibold bg-rose-300/20 text-rose-200 hover:bg-rose-300/30"
                            >
                              Reject
                            </button>
                            <button
                              type="button"
                              className="px-3 py-1 rounded text-xs font-semibold bg-slate-300/20 text-slate-200 hover:bg-slate-300/30"
                            >
                              Abstain
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {!isActive && (
        <div className="rounded-lg border border-amber-300/30 bg-amber-300/10 p-4">
          <p className="text-sm text-amber-200">
            Campaign is not active. Reviewers cannot submit decisions at this time.
          </p>
        </div>
      )}
    </div>
  );
}
