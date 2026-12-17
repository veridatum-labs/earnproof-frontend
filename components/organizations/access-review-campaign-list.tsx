"use client";

import {
  formatCampaignStatus,
  getCampaignStatusTone,
  formatAccessReviewType,
  type AccessReviewCampaign,
} from "@/lib/api/organization-access-review-campaigns";

export function AccessReviewCampaignList({
  campaigns,
  loading,
  onSelectCampaign,
}: {
  campaigns: AccessReviewCampaign[];
  loading: boolean;
  onSelectCampaign: (campaignId: string) => void;
}) {
  if (loading && campaigns.length === 0) {
    return (
      <div className="rounded-lg border border-white/10 bg-white/[0.04] p-8 text-center">
        <p className="text-sm text-slate-300">Loading campaigns...</p>
      </div>
    );
  }

  if (campaigns.length === 0) {
    return (
      <div className="rounded-lg border border-white/10 bg-white/[0.04] p-8 text-center">
        <p className="text-sm text-slate-400">No access review campaigns yet.</p>
        <p className="mt-2 text-xs text-slate-500">
          Create a campaign to schedule access reviews for your organization.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      {campaigns.map((campaign) => (
        <button
          key={campaign.id}
          onClick={() => onSelectCampaign(campaign.id)}
          className="rounded-lg border border-white/10 bg-white/[0.04] p-5 text-left transition hover:bg-white/[0.08]"
          type="button"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-white">
                  Campaign {campaign.id.slice(0, 8)}
                </h3>
                <span
                  className={`text-xs font-semibold px-2 py-1 rounded ${
                    getCampaignStatusTone(campaign.status) === "accent"
                      ? "bg-cyan-300/20 text-cyan-200"
                      : getCampaignStatusTone(campaign.status) === "success"
                        ? "bg-green-300/20 text-green-200"
                        : "bg-amber-300/20 text-amber-200"
                  }`}
                >
                  {formatCampaignStatus(campaign.status)}
                </span>
              </div>

              <div className="mt-3 grid gap-2">
                <div>
                  <p className="text-xs text-slate-400">Review Types</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {campaign.reviewTypes.map((type) => (
                      <span
                        key={type}
                        className="text-xs bg-white/5 px-2 py-1 rounded text-slate-300"
                      >
                        {formatAccessReviewType(type)}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-slate-400">Starts</p>
                    <p className="mt-1 text-sm text-slate-200">
                      {new Date(campaign.startsAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Ends</p>
                    <p className="mt-1 text-sm text-slate-200">
                      {new Date(campaign.endsAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Created</p>
                    <p className="mt-1 text-sm text-slate-200">
                      {new Date(campaign.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">ID</p>
                    <p className="mt-1 font-mono text-xs text-slate-400">
                      {campaign.id.slice(0, 12)}...
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex-shrink-0 text-right">
              <p className="text-xs text-slate-400">View Details</p>
              <p className="mt-1 text-lg">→</p>
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}
