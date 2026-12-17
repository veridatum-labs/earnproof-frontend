"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  getCampaignAssignees,
  getCampaignReviewEvidence,
  getCampaignCompletionSummary,
  formatCampaignStatus,
  getCampaignStatusTone,
  formatAccessReviewType,
  type AccessReviewCampaign,
  type CampaignAssignee,
  type ReviewEvidence,
  type CampaignCompletionSummary,
} from "@/lib/api/organization-access-review-campaigns";
import { AccessReviewCampaignAssigneeProgress } from "./access-review-campaign-assignee-progress";
import { AccessReviewCampaignEvidencePanel } from "./access-review-campaign-evidence-panel";
import { AccessReviewCampaignCompletionSummary } from "./access-review-campaign-completion-summary";

export function AccessReviewCampaignDetail({
  campaign,
  organizationId,
  token,
  onBack,
  onCampaignUpdated,
}: {
  campaign: AccessReviewCampaign;
  organizationId: string;
  token: string;
  onBack: () => void;
  onCampaignUpdated: (campaign: AccessReviewCampaign) => void;
}) {
  const [assignees, setAssignees] = useState<CampaignAssignee[]>([]);
  const [evidence, setEvidence] = useState<ReviewEvidence | null>(null);
  const [summary, setSummary] = useState<CampaignCompletionSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"overview" | "evidence" | "summary">(
    "overview"
  );
  const abortControllerRef = useRef<AbortController | null>(null);

  const loadCampaignData = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const [assigneesData, evidenceData, summaryData] = await Promise.all([
        getCampaignAssignees(token, organizationId, campaign.id, controller.signal),
        getCampaignReviewEvidence(token, organizationId, campaign.id, controller.signal),
        campaign.status === "COMPLETED"
          ? getCampaignCompletionSummary(token, organizationId, campaign.id, controller.signal)
          : Promise.resolve(null),
      ]);

      if (!controller.signal.aborted) {
        setAssignees(assigneesData);
        setEvidence(evidenceData);
        if (summaryData) {
          setSummary(summaryData);
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError("Failed to load campaign details");
        console.error("Error loading campaign data:", err);
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [token, organizationId, campaign.id]);

  useEffect(() => {
    void loadCampaignData();

    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [loadCampaignData]);

  const isCompleted = campaign.status === "COMPLETED";
  const isCancelled = campaign.status === "CANCELLED";
  const isActive = campaign.status === "ACTIVE";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <button
          onClick={onBack}
          className="mb-4 h-10 rounded-md border border-white/15 px-4 text-xs font-semibold text-white hover:bg-white/5"
          type="button"
        >
          ← Back
        </button>

        <div className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-2xl font-bold text-white">Campaign Review</h2>
                <span
                  className={`text-xs font-semibold px-3 py-1 rounded ${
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

              <div className="mt-4 grid gap-3 sm:grid-cols-4">
                <div>
                  <p className="text-xs text-slate-400">Campaign ID</p>
                  <p className="mt-1 font-mono text-sm text-slate-200">
                    {campaign.id.slice(0, 12)}...
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Starts</p>
                  <p className="mt-1 text-sm text-slate-200">
                    {new Date(campaign.startsAt).toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Ends</p>
                  <p className="mt-1 text-sm text-slate-200">
                    {new Date(campaign.endsAt).toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Review Types</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {campaign.reviewTypes.map((type) => (
                      <span
                        key={type}
                        className="text-xs bg-white/10 px-2 py-1 rounded text-slate-300"
                      >
                        {formatAccessReviewType(type)}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => void loadCampaignData()}
                disabled={loading}
                className="h-10 rounded-md border border-white/15 px-4 text-xs font-semibold text-white hover:bg-white/5 disabled:opacity-50"
                type="button"
              >
                {loading ? "Loading..." : "Refresh"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-rose-300/30 bg-rose-300/10 p-4">
          <p className="text-sm text-rose-200">{error}</p>
        </div>
      )}

      {/* Tabs */}
      <div className="flex border-b border-white/10 gap-6">
        {["overview", "evidence", "summary"].map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab as any)}
            className={`pb-3 text-sm font-semibold transition ${
              activeTab === tab
                ? "border-b-2 border-cyan-300 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
            type="button"
          >
            {tab === "overview"
              ? "Reviewers"
              : tab === "evidence"
                ? "Evidence"
                : "Summary"}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === "overview" && (
        <AccessReviewCampaignAssigneeProgress
          assignees={assignees}
          campaignId={campaign.id}
          campaignStatus={campaign.status}
          organizationId={organizationId}
          token={token}
        />
      )}

      {activeTab === "evidence" && evidence && (
        <AccessReviewCampaignEvidencePanel
          evidence={evidence}
          campaignId={campaign.id}
          organizationId={organizationId}
          token={token}
          isActive={isActive}
        />
      )}

      {activeTab === "summary" && isCompleted && summary && (
        <AccessReviewCampaignCompletionSummary summary={summary} />
      )}

      {activeTab === "summary" && !isCompleted && (
        <div className="rounded-lg border border-white/10 bg-white/[0.04] p-6 text-center">
          <p className="text-sm text-slate-300">
            Summary will be available once the campaign is completed.
          </p>
        </div>
      )}
    </div>
  );
}
