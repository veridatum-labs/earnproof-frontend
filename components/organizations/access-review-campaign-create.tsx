"use client";

import { FormEvent, useCallback, useState } from "react";
import {
  createAccessReviewCampaign,
  ACCESS_REVIEW_TYPES,
  validateCampaignDateRange,
  validateReviewTypes,
  validateAssignees,
  type AccessReviewCampaign,
  type CreateAccessReviewCampaignRequest,
  type AccessReviewType,
} from "@/lib/api/organization-access-review-campaigns";
import { normalizeError } from "@/lib/api/error-normalization";

export function AccessReviewCampaignCreate({
  organizationId,
  token,
  onCampaignCreated,
}: {
  organizationId: string;
  token: string;
  onCampaignCreated: (campaign: AccessReviewCampaign) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Form state
  const [selectedTypes, setSelectedTypes] = useState<AccessReviewType[]>([]);
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [assigneeInput, setAssigneeInput] = useState("");
  const [assignees, setAssignees] = useState<string[]>([]);

  const handleAddAssignee = useCallback(() => {
    const trimmed = assigneeInput.trim();
    if (!trimmed) return;

    const error = validateAssignees([trimmed]);
    if (error) {
      setError(error);
      return;
    }

    if (assignees.includes(trimmed)) {
      setError("This wallet address is already added");
      return;
    }

    setAssignees((prev) => [...prev, trimmed]);
    setAssigneeInput("");
    setError(null);
  }, [assigneeInput, assignees]);

  const handleRemoveAssignee = useCallback((address: string) => {
    setAssignees((prev) => prev.filter((a) => a !== address));
  }, []);

  const handleTypeChange = useCallback((type: AccessReviewType, checked: boolean) => {
    setSelectedTypes((prev) =>
      checked ? [...prev, type] : prev.filter((t) => t !== type)
    );
  }, []);

  const handleSubmit = useCallback(
    async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      setError(null);

      // Validate inputs
      const typeError = validateReviewTypes(selectedTypes);
      if (typeError) {
        setError(typeError);
        return;
      }

      const dateError = validateCampaignDateRange(startsAt, endsAt);
      if (dateError) {
        setError(dateError);
        return;
      }

      const assigneeError = validateAssignees(assignees);
      if (assigneeError) {
        setError(assigneeError);
        return;
      }

      setLoading(true);

      try {
        const request: CreateAccessReviewCampaignRequest = {
          reviewTypes: selectedTypes,
          startsAt,
          endsAt,
          assigneeWalletAddresses: assignees,
        };

        const campaign = await createAccessReviewCampaign(
          token,
          organizationId,
          request,
          new AbortSignal()
        );

        setSuccess(true);
        onCampaignCreated(campaign);

        // Reset form
        setSelectedTypes([]);
        setStartsAt("");
        setEndsAt("");
        setAssignees([]);
        setAssigneeInput("");
      } catch (err) {
        const normalized = await normalizeError(err);
        setError(normalized.message || "Failed to create campaign");
        console.error("Error creating campaign:", err);
      } finally {
        setLoading(false);
      }
    },
    [selectedTypes, startsAt, endsAt, assignees, token, organizationId, onCampaignCreated]
  );

  if (success) {
    return (
      <div className="rounded-lg border border-green-300/30 bg-green-300/10 p-5">
        <h3 className="text-base font-semibold text-green-100">Campaign Created</h3>
        <p className="mt-2 text-sm text-green-200">
          Your access review campaign has been created successfully.
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border border-white/10 bg-white/[0.04] p-6 space-y-6"
    >
      <div>
        <h3 className="text-lg font-semibold text-white mb-4">Create Access Review Campaign</h3>

        {error && (
          <div className="rounded-md border border-rose-300/30 bg-rose-300/10 p-3 mb-4">
            <p className="text-sm text-rose-200">{error}</p>
          </div>
        )}

        {/* Review Types */}
        <div className="mb-6">
          <label className="block text-sm font-semibold text-white mb-3">
            What to Review
          </label>
          <div className="space-y-3">
            {ACCESS_REVIEW_TYPES.map((type) => (
              <label key={type} className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedTypes.includes(type)}
                  onChange={(e) => handleTypeChange(type, e.target.checked)}
                  className="w-4 h-4 rounded border-white/20 bg-white/5"
                />
                <span className="text-sm text-slate-300">
                  {type === "MEMBER_ACCESS"
                    ? "Member Roles & Permissions"
                    : type === "API_KEYS"
                      ? "API Keys & Tokens"
                      : "Support Access & Accounts"}
                </span>
              </label>
            ))}
          </div>
        </div>

        {/* Date Range */}
        <div className="grid gap-4 sm:grid-cols-2 mb-6">
          <div>
            <label className="block text-sm font-semibold text-white mb-2">
              Campaign Starts
            </label>
            <input
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              required
              className="w-full px-3 py-2 rounded border border-white/10 bg-white/5 text-white placeholder-slate-500 focus:border-cyan-300 focus:outline-none text-sm"
            />
            <p className="mt-1 text-xs text-slate-400">
              When reviewers can start their reviews
            </p>
          </div>

          <div>
            <label className="block text-sm font-semibold text-white mb-2">
              Campaign Ends
            </label>
            <input
              type="datetime-local"
              value={endsAt}
              onChange={(e) => setEndsAt(e.target.value)}
              required
              className="w-full px-3 py-2 rounded border border-white/10 bg-white/5 text-white placeholder-slate-500 focus:border-cyan-300 focus:outline-none text-sm"
            />
            <p className="mt-1 text-xs text-slate-400">
              Deadline for submitting reviews (1-90 days)
            </p>
          </div>
        </div>

        {/* Assignees */}
        <div className="mb-6">
          <label className="block text-sm font-semibold text-white mb-3">
            Assign Reviewers
          </label>
          <div className="flex gap-2 mb-3">
            <input
              type="text"
              value={assigneeInput}
              onChange={(e) => setAssigneeInput(e.target.value)}
              placeholder="Enter Stellar wallet address (G...)"
              className="flex-1 px-3 py-2 rounded border border-white/10 bg-white/5 text-white placeholder-slate-500 focus:border-cyan-300 focus:outline-none text-sm"
              onKeyPress={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddAssignee();
                }
              }}
            />
            <button
              type="button"
              onClick={handleAddAssignee}
              className="px-4 py-2 rounded bg-white/10 text-white text-sm font-semibold hover:bg-white/15"
            >
              Add
            </button>
          </div>

          {assignees.length > 0 && (
            <div className="space-y-2">
              {assignees.map((address) => (
                <div
                  key={address}
                  className="flex items-center justify-between p-3 rounded border border-white/10 bg-white/5"
                >
                  <code className="text-xs text-slate-300">{address}</code>
                  <button
                    type="button"
                    onClick={() => handleRemoveAssignee(address)}
                    className="text-xs text-rose-400 hover:text-rose-300"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}

          <p className="mt-3 text-xs text-slate-400">
            Added {assignees.length} reviewer(s). Reviewers cannot certify their own access.
          </p>
        </div>

        {/* Submit */}
        <div className="flex gap-3">
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 rounded bg-cyan-300 text-slate-950 text-sm font-semibold hover:bg-cyan-200 disabled:opacity-50"
          >
            {loading ? "Creating..." : "Create Campaign"}
          </button>
        </div>
      </div>
    </form>
  );
}
