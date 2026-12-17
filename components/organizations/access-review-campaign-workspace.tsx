"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  getAccessReviewCampaigns,
  createAccessReviewCampaign,
  getCampaignAssignees,
  getCampaignReviewEvidence,
  getCampaignCompletionSummary,
  formatCampaignStatus,
  getCampaignStatusTone,
  type AccessReviewCampaign,
  type CampaignAssignee,
  type ReviewEvidence,
  type CampaignCompletionSummary,
  type CreateAccessReviewCampaignRequest,
} from "@/lib/api/organization-access-review-campaigns";
import { readStoredSession, type Session as SessionData } from "@/lib/session";
import { AccessReviewCampaignList } from "./access-review-campaign-list";
import { AccessReviewCampaignCreate } from "./access-review-campaign-create";
import { AccessReviewCampaignDetail } from "./access-review-campaign-detail";

export function AccessReviewCampaignWorkspace({
  organizationId,
}: {
  organizationId: string;
}) {
  const [session] = useState<SessionData | null>(() => readStoredSession());
  const [campaigns, setCampaigns] = useState<AccessReviewCampaign[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const sessionToken = session?.token ?? null;

  const loadCampaigns = useCallback(async () => {
    if (!sessionToken) {
      return;
    }

    // Cancel any pending request
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const result = await getAccessReviewCampaigns(
        sessionToken,
        organizationId,
        controller.signal
      );

      if (!controller.signal.aborted) {
        setCampaigns(result);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError("Failed to load access review campaigns. Please try again.");
        console.error("Error loading campaigns:", err);
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [sessionToken, organizationId]);

  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        void loadCampaigns();
      }
    });

    return () => {
      active = false;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [loadCampaigns]);

  const handleCampaignCreated = useCallback(
    (campaign: AccessReviewCampaign) => {
      setCampaigns((prev) => [campaign, ...prev]);
      setShowCreateForm(false);
      setSelectedCampaignId(campaign.id);
    },
    []
  );

  const handleCampaignUpdated = useCallback(
    (updatedCampaign: AccessReviewCampaign) => {
      setCampaigns((prev) =>
        prev.map((c) => (c.id === updatedCampaign.id ? updatedCampaign : c))
      );
    },
    []
  );

  // Check if user has admin role
  const isAdmin = session?.user.role === "ADMIN" || session?.user.role === "ISSUER";

  if (!session) {
    return (
      <div className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
        <h2 className="text-xl font-semibold text-white">Authentication Required</h2>
        <p className="mt-2 text-sm leading-6 text-slate-300">
          Please authenticate with a Stellar wallet to access access review campaigns.
        </p>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="rounded-lg border border-amber-300/30 bg-amber-300/10 p-5">
        <h2 className="text-xl font-semibold text-amber-100">Access Restricted</h2>
        <p className="mt-2 text-sm leading-6 text-amber-200">
          Access review campaign management requires administrative access. Contact your
          administrator if you need access.
        </p>
      </div>
    );
  }

  if (selectedCampaignId && !showCreateForm) {
    const campaign = campaigns.find((c) => c.id === selectedCampaignId);
    if (!campaign) {
      return null;
    }
    return (
      <AccessReviewCampaignDetail
        campaign={campaign}
        organizationId={organizationId}
        token={sessionToken!}
        onBack={() => setSelectedCampaignId(null)}
        onCampaignUpdated={handleCampaignUpdated}
      />
    );
  }

  if (showCreateForm) {
    return (
      <div className="grid gap-6">
        <button
          className="h-10 rounded-md border border-white/15 px-4 text-xs font-semibold text-white hover:bg-white/5"
          onClick={() => setShowCreateForm(false)}
          type="button"
        >
          ← Back to Campaigns
        </button>
        <AccessReviewCampaignCreate
          organizationId={organizationId}
          token={sessionToken!}
          onCampaignCreated={handleCampaignCreated}
        />
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-semibold text-white">Access Review Campaigns</h2>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            Schedule periodic reviews of member roles, API keys, and support access.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            className="h-10 rounded-md border border-white/15 px-4 text-xs font-semibold text-white disabled:opacity-50 hover:bg-white/5"
            disabled={loading}
            onClick={() => void loadCampaigns()}
            type="button"
          >
            {loading ? "Loading..." : "Refresh"}
          </button>
          <button
            className="h-10 rounded-md bg-cyan-300 px-4 text-xs font-semibold text-slate-950 hover:bg-cyan-200 disabled:opacity-50"
            onClick={() => setShowCreateForm(true)}
            type="button"
          >
            Create Campaign
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-rose-300/30 bg-rose-300/10 p-3">
          <p className="text-sm text-rose-200" role="alert">
            {error}
          </p>
        </div>
      )}

      <AccessReviewCampaignList
        campaigns={campaigns}
        loading={loading}
        onSelectCampaign={(id) => setSelectedCampaignId(id)}
      />
    </div>
  );
}
