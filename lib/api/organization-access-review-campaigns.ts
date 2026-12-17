import { apiClient, bearer, retryRead, retryMutation } from "./client";
import { normalizeError, type NormalizedError } from "./error-normalization";

/**
 * Organization access review campaigns API
 *
 * Owners schedule periodic reviews of member roles, keys, and support access.
 * Reviewers independently certify access decisions, with safeguards to prevent
 * self-certification of restricted access.
 */

export const ACCESS_REVIEW_TYPES = ["MEMBER_ACCESS", "API_KEYS", "SUPPORT_ACCESS"] as const;
export type AccessReviewType = (typeof ACCESS_REVIEW_TYPES)[number];

export const CAMPAIGN_STATUSES = ["PENDING", "ACTIVE", "PAUSED", "COMPLETED", "CANCELLED"] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const REVIEW_DECISION_STATUSES = ["PENDING", "APPROVED", "REJECTED", "ABSTAINED"] as const;
export type ReviewDecisionStatus = (typeof REVIEW_DECISION_STATUSES)[number];

export type AccessReviewCampaign = {
  id: string;
  organizationId: string;
  status: CampaignStatus;
  reviewTypes: AccessReviewType[];
  createdBy: string; // User ID of campaign creator
  scheduledAt: string;
  startsAt: string;
  endsAt: string;
  createdAt: string;
  updatedAt: string;
};

export type CampaignAssignee = {
  id: string;
  campaignId: string;
  userId: string;
  walletAddress: string;
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "SKIPPED";
  completedAt?: string | null;
  createdAt: string;
};

export type AccessItem = {
  id: string;
  type: AccessReviewType;
  subjectId: string; // Member ID, API Key ID, or support account ID
  subjectLabel: string;
  scope: string; // Role, key permissions, or support tier
  grantedAt: string;
  grantedBy?: string;
};

export type ReviewEvidence = {
  items: AccessItem[];
  lastReviewedAt?: string | null;
  changesSinceLastReview: AccessItem[];
};

export type AccessReviewDecision = {
  id: string;
  campaignId: string;
  assigneeId: string;
  itemId: string; // AccessItem ID
  decision: ReviewDecisionStatus;
  reasoning?: string;
  decidedAt: string;
  createdAt: string;
};

export type CampaignCompletionSummary = {
  campaignId: string;
  totalReviewers: number;
  completedReviewers: number;
  totalItems: number;
  approvedItems: number;
  rejectedItems: number;
  abstainedItems: number;
  completedAt: string;
};

export type CreateAccessReviewCampaignRequest = {
  reviewTypes: AccessReviewType[];
  startsAt: string; // ISO 8601 datetime
  endsAt: string; // ISO 8601 datetime
  assigneeWalletAddresses: string[];
};

export type UpdateAccessReviewCampaignRequest = {
  status?: CampaignStatus;
  endsAt?: string;
};

/**
 * API error wrapper
 */
export type ApiResult<T> =
  | { success: true; data: T }
  | { success: false; error: NormalizedError };

/**
 * List access review campaigns for an organization
 */
export async function getAccessReviewCampaigns(
  token: string,
  organizationId: string,
  signal: AbortSignal
): Promise<AccessReviewCampaign[]> {
  return retryRead(async (signal) => {
    return apiClient<AccessReviewCampaign[]>({
      path: `/organizations/${organizationId}/access-review-campaigns`,
      method: "GET",
      headers: bearer(token),
      signal,
    });
  }, signal);
}

/**
 * Get a specific access review campaign
 */
export async function getAccessReviewCampaign(
  token: string,
  organizationId: string,
  campaignId: string,
  signal: AbortSignal
): Promise<AccessReviewCampaign> {
  return retryRead(async (signal) => {
    return apiClient<AccessReviewCampaign>({
      path: `/organizations/${organizationId}/access-review-campaigns/${campaignId}`,
      method: "GET",
      headers: bearer(token),
      signal,
    });
  }, signal);
}

/**
 * Create a new access review campaign
 */
export async function createAccessReviewCampaign(
  token: string,
  organizationId: string,
  request: CreateAccessReviewCampaignRequest,
  signal: AbortSignal
): Promise<AccessReviewCampaign> {
  return retryMutation(async (signal) => {
    return apiClient<AccessReviewCampaign>({
      path: `/organizations/${organizationId}/access-review-campaigns`,
      method: "POST",
      headers: bearer(token),
      body: JSON.stringify(request),
      signal,
    });
  }, signal);
}

/**
 * Update an access review campaign status or deadline
 */
export async function updateAccessReviewCampaign(
  token: string,
  organizationId: string,
  campaignId: string,
  request: UpdateAccessReviewCampaignRequest,
  signal: AbortSignal
): Promise<AccessReviewCampaign> {
  return retryMutation(async (signal) => {
    return apiClient<AccessReviewCampaign>({
      path: `/organizations/${organizationId}/access-review-campaigns/${campaignId}`,
      method: "PATCH",
      headers: bearer(token),
      body: JSON.stringify(request),
      signal,
    });
  }, signal);
}

/**
 * Get campaign assignees and their progress
 */
export async function getCampaignAssignees(
  token: string,
  organizationId: string,
  campaignId: string,
  signal: AbortSignal
): Promise<CampaignAssignee[]> {
  return retryRead(async (signal) => {
    return apiClient<CampaignAssignee[]>({
      path: `/organizations/${organizationId}/access-review-campaigns/${campaignId}/assignees`,
      method: "GET",
      headers: bearer(token),
      signal,
    });
  }, signal);
}

/**
 * Get access items to review for a campaign
 */
export async function getCampaignReviewEvidence(
  token: string,
  organizationId: string,
  campaignId: string,
  signal: AbortSignal
): Promise<ReviewEvidence> {
  return retryRead(async (signal) => {
    return apiClient<ReviewEvidence>({
      path: `/organizations/${organizationId}/access-review-campaigns/${campaignId}/evidence`,
      method: "GET",
      headers: bearer(token),
      signal,
    });
  }, signal);
}

/**
 * Submit an access review decision
 * Includes safeguard check to prevent self-certification
 */
export async function submitAccessReviewDecision(
  token: string,
  organizationId: string,
  campaignId: string,
  assigneeId: string,
  itemId: string,
  decision: ReviewDecisionStatus,
  reasoning?: string,
  signal?: AbortSignal
): Promise<ApiResult<AccessReviewDecision>> {
  try {
    const result = await retryMutation(async (signal) => {
      return apiClient<AccessReviewDecision>({
        path: `/organizations/${organizationId}/access-review-campaigns/${campaignId}/decisions`,
        method: "POST",
        headers: bearer(token),
        body: JSON.stringify({
          assigneeId,
          itemId,
          decision,
          reasoning,
        }),
        signal: signal!,
      });
    }, signal!);
    return { success: true, data: result };
  } catch (error) {
    const normalizedError = await normalizeError(error);
    return { success: false, error: normalizedError };
  }
}

/**
 * Get campaign completion summary
 */
export async function getCampaignCompletionSummary(
  token: string,
  organizationId: string,
  campaignId: string,
  signal: AbortSignal
): Promise<CampaignCompletionSummary> {
  return retryRead(async (signal) => {
    return apiClient<CampaignCompletionSummary>({
      path: `/organizations/${organizationId}/access-review-campaigns/${campaignId}/summary`,
      method: "GET",
      headers: bearer(token),
      signal,
    });
  }, signal);
}

/**
 * Get reviewer's decisions for auditing/completion tracking
 */
export async function getReviewerDecisions(
  token: string,
  organizationId: string,
  campaignId: string,
  assigneeId: string,
  signal: AbortSignal
): Promise<AccessReviewDecision[]> {
  return retryRead(async (signal) => {
    return apiClient<AccessReviewDecision[]>({
      path: `/organizations/${organizationId}/access-review-campaigns/${campaignId}/assignees/${assigneeId}/decisions`,
      method: "GET",
      headers: bearer(token),
      signal,
    });
  }, signal);
}

/**
 * Validation and formatting utilities
 */

export function formatCampaignStatus(status: CampaignStatus): string {
  switch (status) {
    case "PENDING":
      return "Pending";
    case "ACTIVE":
      return "Active";
    case "PAUSED":
      return "Paused";
    case "COMPLETED":
      return "Completed";
    case "CANCELLED":
      return "Cancelled";
    default:
      return status;
  }
}

export function getCampaignStatusTone(
  status: CampaignStatus
): "success" | "warning" | "accent" | "destructive" {
  switch (status) {
    case "ACTIVE":
      return "accent";
    case "PENDING":
      return "warning";
    case "COMPLETED":
      return "success";
    case "PAUSED":
    case "CANCELLED":
      return "warning";
    default:
      return "accent";
  }
}

export function formatReviewDecision(status: ReviewDecisionStatus): string {
  switch (status) {
    case "PENDING":
      return "Pending Review";
    case "APPROVED":
      return "Approved";
    case "REJECTED":
      return "Rejected";
    case "ABSTAINED":
      return "Abstained";
    default:
      return status;
  }
}

export function formatAccessReviewType(type: AccessReviewType): string {
  switch (type) {
    case "MEMBER_ACCESS":
      return "Member Roles";
    case "API_KEYS":
      return "API Keys";
    case "SUPPORT_ACCESS":
      return "Support Access";
    default:
      return type;
  }
}

export function validateCampaignDateRange(
  startsAt: string,
  endsAt: string
): string | null {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const now = new Date();

  if (isNaN(start.getTime())) {
    return "Start date is invalid";
  }
  if (isNaN(end.getTime())) {
    return "End date is invalid";
  }
  if (start >= end) {
    return "Start date must be before end date";
  }
  if (end <= now) {
    return "End date must be in the future";
  }
  if (start < now) {
    return "Start date must not be in the past";
  }

  const durationDays = (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24);
  if (durationDays < 1) {
    return "Campaign must run for at least 1 day";
  }
  if (durationDays > 90) {
    return "Campaign duration cannot exceed 90 days";
  }

  return null;
}

export function validateReviewTypes(types: AccessReviewType[]): string | null {
  if (!types || types.length === 0) {
    return "Select at least one access review type";
  }
  if (types.length > ACCESS_REVIEW_TYPES.length) {
    return "Invalid review types provided";
  }
  const invalid = types.filter(
    (t) => !(ACCESS_REVIEW_TYPES as readonly string[]).includes(t)
  );
  if (invalid.length > 0) {
    return `Invalid review types: ${invalid.join(", ")}`;
  }
  return null;
}

export function validateAssignees(addresses: string[]): string | null {
  if (!addresses || addresses.length === 0) {
    return "Assign at least one reviewer";
  }
  if (addresses.length > 50) {
    return "Cannot assign more than 50 reviewers";
  }

  for (const addr of addresses) {
    if (!/^G[A-Z2-7]{55}$/.test(addr.trim())) {
      return `Invalid Stellar wallet address: ${addr}`;
    }
  }

  // Check for duplicates
  const unique = new Set(addresses.map((a) => a.trim()));
  if (unique.size !== addresses.length) {
    return "Duplicate wallet addresses detected";
  }

  return null;
}
