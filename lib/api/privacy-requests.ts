import { z } from "zod";
import { appConfig } from "@/config/app";
import { apiClient, bearer } from "@/lib/api/client";
import { validateApiResponse } from "@/lib/validation/runtime-response";

export const PRIVACY_REQUEST_TYPES = [
  "ACCESS",
  "CORRECTION",
  "EXPORT",
  "RESTRICTION",
  "DELETION",
] as const;

export type PrivacyRequestType = (typeof PRIVACY_REQUEST_TYPES)[number];

export const PRIVACY_REQUEST_STATUSES = [
  "SUBMITTED",
  "IDENTITY_CONFIRMED",
  "IN_REVIEW",
  "PROCESSING",
  "READY",
  "COMPLETED",
  "PARTIALLY_COMPLETED",
  "REJECTED",
  "EXPIRED",
  "CANCELLED",
] as const;

export type PrivacyRequestStatus = (typeof PRIVACY_REQUEST_STATUSES)[number];

export const MAX_PRIVACY_REQUESTS = 50;
export const MAX_TIMELINE_EVENTS = 25;
export const MAX_PRIVACY_DETAILS_LENGTH = 500;
export const DEADLINE_DUE_SOON_MS = 72 * 60 * 60 * 1000;

export const IMMUTABLE_LEDGER_DISCLOSURE =
  "Deletion applies only to mutable off-chain EarnProof records. Immutable Stellar ledger transactions, on-chain anchors, and cryptographic commitments cannot be deleted or altered.";

const walletAddressSchema = z.string().regex(/^G[A-Z2-7]{55}$/);
const networkSchema = z.enum(["testnet", "public"]);

export const privacyRequestTimelineEventSchema = z.object({
  id: z.string().min(1),
  status: z.enum(PRIVACY_REQUEST_STATUSES),
  occurredAt: z.iso.datetime(),
  summary: z.string().min(1),
});

export type PrivacyRequestTimelineEvent = z.infer<typeof privacyRequestTimelineEventSchema>;

export const privacyRequestRecordSchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
  type: z.enum(PRIVACY_REQUEST_TYPES),
  status: z.enum(PRIVACY_REQUEST_STATUSES),
  submittedAt: z.iso.datetime(),
  dueAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  resultAvailable: z.boolean(),
  resultExpiresAt: z.iso.datetime().nullable(),
  immutableLedgerScopeNote: z.string().nullable(),
  timeline: z.array(privacyRequestTimelineEventSchema),
  auditRef: z.string().min(1),
});

export type PrivacyRequestRecord = z.infer<typeof privacyRequestRecordSchema>;

export const privacyIdentityConfirmationSchema = z.object({
  grantId: z.string().min(1),
  userId: z.string().min(1),
  verifiedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  auditRef: z.string().min(1),
});

export type PrivacyIdentityConfirmation = z.infer<typeof privacyIdentityConfirmationSchema>;

export const privacyIdentityChallengeSchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
  walletAddress: walletAddressSchema,
  network: networkSchema,
  message: z.string().min(1),
  expiresAt: z.iso.datetime(),
});

export type PrivacyIdentityChallenge = z.infer<typeof privacyIdentityChallengeSchema>;

export const privacyRequestListResponseSchema = z.object({
  userId: z.string().min(1),
  requests: z.array(privacyRequestRecordSchema),
  identityConfirmation: privacyIdentityConfirmationSchema.nullable(),
  auditRef: z.string().min(1),
});

export type PrivacyRequestListResponse = z.infer<typeof privacyRequestListResponseSchema>;

export const privacyRequestResultSchema = z.object({
  requestId: z.string().min(1),
  userId: z.string().min(1),
  downloadUrl: z.string().min(1).nullable(),
  expiresAt: z.iso.datetime(),
  sha256: z.string().regex(/^[a-fA-F0-9]{64}$/).nullable(),
  summary: z.string().min(1),
  auditRef: z.string().min(1),
});

export type PrivacyRequestResult = z.infer<typeof privacyRequestResultSchema>;

export type CreatePrivacyRequestInput = {
  type: PrivacyRequestType;
  details: string;
  acknowledgedImmutableLedger: boolean;
};

export type DeadlineStatus = "on_track" | "due_soon" | "overdue" | "completed";

const TERMINAL_STATUSES = new Set<PrivacyRequestStatus>([
  "COMPLETED",
  "PARTIALLY_COMPLETED",
  "REJECTED",
  "EXPIRED",
  "CANCELLED",
]);

const RETRIEVABLE_STATUSES = new Set<PrivacyRequestStatus>([
  "READY",
  "COMPLETED",
  "PARTIALLY_COMPLETED",
]);

function requireAuthHeaders(token: string): Record<string, string> {
  if (!token || !token.trim()) {
    throw new Error("Authentication required for privacy requests.");
  }
  return bearer(token);
}

export function isSafePrivacyDownloadUrl(rawUrl: string): boolean {
  if (rawUrl.startsWith("/") && !rawUrl.startsWith("//")) {
    return true;
  }
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Exact boundary: identity confirmation is valid only when bound to the user,
 * verifiedAt <= now, and now < Date.parse(expiresAt).
 */
export function isIdentityConfirmationValid(
  confirmation: PrivacyIdentityConfirmation | null,
  userId: string,
  now: number = Date.now(),
): confirmation is PrivacyIdentityConfirmation {
  if (!confirmation || confirmation.userId !== userId) {
    return false;
  }
  const verifiedMs = Date.parse(confirmation.verifiedAt);
  const expiresMs = Date.parse(confirmation.expiresAt);
  return Number.isFinite(verifiedMs) && Number.isFinite(expiresMs) && verifiedMs <= now && now < expiresMs;
}

/**
 * Exact boundary: result is expired when status === "EXPIRED" or
 * now >= Date.parse(resultExpiresAt).
 */
export function isPrivacyResultExpired(
  request: Pick<PrivacyRequestRecord, "status" | "resultExpiresAt">,
  now: number = Date.now(),
): boolean {
  if (request.status === "EXPIRED") {
    return true;
  }
  if (!request.resultExpiresAt) {
    return false;
  }
  const expiresMs = Date.parse(request.resultExpiresAt);
  return !Number.isFinite(expiresMs) || now >= expiresMs;
}

export function isPrivacyResultRetrievable(
  request: PrivacyRequestRecord,
  userId: string,
  now: number = Date.now(),
): boolean {
  if (request.userId !== userId || !request.resultAvailable) {
    return false;
  }
  if (!RETRIEVABLE_STATUSES.has(request.status)) {
    return false;
  }
  return !isPrivacyResultExpired(request, now);
}

/**
 * Exact boundary: for non-terminal requests, now >= Date.parse(dueAt) is overdue.
 */
export function classifyDeadlineStatus(
  request: Pick<PrivacyRequestRecord, "status" | "dueAt">,
  now: number = Date.now(),
): DeadlineStatus {
  if (TERMINAL_STATUSES.has(request.status)) {
    return "completed";
  }
  const dueMs = Date.parse(request.dueAt);
  if (!Number.isFinite(dueMs) || now >= dueMs) {
    return "overdue";
  }
  if (dueMs - now <= DEADLINE_DUE_SOON_MS) {
    return "due_soon";
  }
  return "on_track";
}

export function privacyIdentityChallengeMessage(
  challenge: Omit<PrivacyIdentityChallenge, "message">,
): string {
  return JSON.stringify({
    purpose: "earnproof.privacy-identity-confirmation.v1",
    userId: challenge.userId,
    network: challenge.network,
    walletAddress: challenge.walletAddress,
    challengeId: challenge.id,
    expiresAt: challenge.expiresAt,
  });
}

function normalizeRequestRecord(
  record: PrivacyRequestRecord,
  expectedUserId: string,
): PrivacyRequestRecord {
  if (record.userId !== expectedUserId) {
    throw new Error("Privacy request user scope mismatch.");
  }
  const sortedTimeline = [...record.timeline]
    .sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt))
    .slice(0, MAX_TIMELINE_EVENTS);
  return {
    ...record,
    timeline: sortedTimeline,
  };
}

export async function listPrivacyRequests(
  token: string,
  userId: string,
  signal?: AbortSignal,
): Promise<PrivacyRequestListResponse> {
  const response = validateApiResponse(
    privacyRequestListResponseSchema,
    await apiClient<unknown>({
      path: "/privacy/requests",
      method: "GET",
      headers: requireAuthHeaders(token),
      signal,
      skipCoalescing: true,
    }),
  );

  if (response.userId !== userId) {
    throw new Error("Privacy workspace user scope mismatch.");
  }
  if (response.identityConfirmation && response.identityConfirmation.userId !== userId) {
    throw new Error("Identity confirmation user scope mismatch.");
  }

  const normalizedRequests = response.requests
    .map((req) => normalizeRequestRecord(req, userId))
    .sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt))
    .slice(0, MAX_PRIVACY_REQUESTS);

  return {
    ...response,
    requests: normalizedRequests,
  };
}

export async function createPrivacyRequest(
  token: string,
  userId: string,
  input: CreatePrivacyRequestInput,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<PrivacyRequestRecord> {
  if (!idempotencyKey || !idempotencyKey.trim()) {
    throw new Error("An idempotency key is required to create a privacy request.");
  }
  const trimmedDetails = input.details.trim();
  if (trimmedDetails.length > MAX_PRIVACY_DETAILS_LENGTH) {
    throw new Error(`Request details must be ${MAX_PRIVACY_DETAILS_LENGTH} characters or fewer.`);
  }
  if (input.type === "DELETION" && !input.acknowledgedImmutableLedger) {
    throw new Error(
      "You must acknowledge that immutable ledger data cannot be deleted before submitting a deletion request.",
    );
  }

  const created = validateApiResponse(
    privacyRequestRecordSchema,
    await apiClient<unknown>({
      path: "/privacy/requests",
      method: "POST",
      headers: {
        ...requireAuthHeaders(token),
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        type: input.type,
        details: trimmedDetails,
        acknowledgedImmutableLedger: input.acknowledgedImmutableLedger,
      }),
      signal,
    }),
  );

  return normalizeRequestRecord(created, userId);
}

export async function createPrivacyIdentityChallenge(
  token: string,
  userId: string,
  walletAddress: string,
  signal?: AbortSignal,
  now: number = Date.now(),
): Promise<PrivacyIdentityChallenge> {
  walletAddressSchema.parse(walletAddress);

  const challenge = validateApiResponse(
    privacyIdentityChallengeSchema,
    await apiClient<unknown>({
      path: "/privacy/step-up/challenges",
      method: "POST",
      headers: requireAuthHeaders(token),
      signal,
    }),
  );

  if (
    challenge.userId !== userId ||
    challenge.walletAddress !== walletAddress ||
    challenge.network !== appConfig.stellarNetwork ||
    now >= Date.parse(challenge.expiresAt) ||
    challenge.message !== privacyIdentityChallengeMessage(challenge)
  ) {
    throw new Error("Invalid or expired identity confirmation challenge.");
  }

  return challenge;
}

export async function verifyPrivacyIdentityChallenge(
  token: string,
  userId: string,
  challenge: PrivacyIdentityChallenge,
  signature: string,
  signal?: AbortSignal,
  now: number = Date.now(),
): Promise<PrivacyIdentityConfirmation> {
  if (
    challenge.userId !== userId ||
    challenge.network !== appConfig.stellarNetwork ||
    now >= Date.parse(challenge.expiresAt) ||
    challenge.message !== privacyIdentityChallengeMessage(challenge)
  ) {
    throw new Error("Invalid or expired identity confirmation challenge.");
  }
  if (!signature || !signature.trim()) {
    throw new Error("A wallet signature is required to confirm identity.");
  }

  const confirmation = validateApiResponse(
    privacyIdentityConfirmationSchema,
    await apiClient<unknown>({
      path: "/privacy/step-up/verify",
      method: "POST",
      headers: requireAuthHeaders(token),
      body: JSON.stringify({
        challengeId: challenge.id,
        signature,
        network: challenge.network,
      }),
      signal,
    }),
  );

  if (confirmation.userId !== userId || now >= Date.parse(confirmation.expiresAt)) {
    throw new Error("Identity confirmation was not verified or has expired.");
  }

  return confirmation;
}

export async function retrievePrivacyRequestResult(
  token: string,
  userId: string,
  request: PrivacyRequestRecord,
  identityConfirmation: PrivacyIdentityConfirmation | null,
  signal?: AbortSignal,
  now: number = Date.now(),
): Promise<PrivacyRequestResult> {
  if (!isIdentityConfirmationValid(identityConfirmation, userId, now)) {
    throw new Error("Recent identity confirmation is required before retrieving results.");
  }
  if (!isPrivacyResultRetrievable(request, userId, now)) {
    throw new Error("Privacy request result is expired or not available.");
  }

  const result = validateApiResponse(
    privacyRequestResultSchema,
    await apiClient<unknown>({
      path: `/privacy/requests/${encodeURIComponent(request.id)}/result`,
      method: "POST",
      headers: requireAuthHeaders(token),
      body: JSON.stringify({
        identityGrantId: identityConfirmation.grantId,
      }),
      signal,
    }),
  );

  if (result.userId !== userId || result.requestId !== request.id) {
    throw new Error("Privacy request result scope mismatch.");
  }
  if (result.downloadUrl && !isSafePrivacyDownloadUrl(result.downloadUrl)) {
    throw new Error("Privacy request download URL was rejected.");
  }
  const resultExpiresMs = Date.parse(result.expiresAt);
  if (!Number.isFinite(resultExpiresMs) || now >= resultExpiresMs) {
    throw new Error("Privacy request result has expired.");
  }
  if (
    request.resultExpiresAt &&
    Number.isFinite(Date.parse(request.resultExpiresAt)) &&
    resultExpiresMs > Date.parse(request.resultExpiresAt)
  ) {
    throw new Error("Result download link exceeds request retention deadline.");
  }

  return result;
}
