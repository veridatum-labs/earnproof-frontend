import { appConfig } from "@/config/app";
import { apiClient, bearer } from "@/lib/api/client";
import { validateApiResponse } from "@/lib/validation/runtime-response";
import {
  isExportDownloadable,
  isExportInProgress,
  isSafeDownloadUrl,
  isStepUpValid,
  isTypedConfirmationValid,
  organizationArchivalPreflightSchema,
  organizationArchiveResultSchema,
  organizationExportDownloadSchema,
  organizationExportJobSchema,
  organizationStepUpChallengeSchema,
  organizationStepUpStateSchema,
  stellarWalletAddressSchema,
  stepUpChallengeMessage,
  type OrganizationArchivalPreflight,
  type OrganizationArchiveResult,
  type OrganizationExportDownload,
  type OrganizationExportJob,
  type OrganizationStepUpChallenge,
  type OrganizationStepUpState,
} from "@/lib/validation/organization-archival";

export type {
  OrganizationArchivalPreflight,
  OrganizationArchiveResult,
  OrganizationExportDownload,
  OrganizationExportJob,
  OrganizationStepUpChallenge,
  OrganizationStepUpState,
};

function requireAuthHeaders(token: string): Record<string, string> {
  if (!token || !token.trim()) {
    throw new Error("Authentication required for organization archival.");
  }
  return bearer(token);
}

function orgPath(organizationId: string): string {
  return `/organizations/${encodeURIComponent(organizationId)}`;
}

function ifMatch(version: number): Record<string, string> {
  return { "If-Match": `"${version}"` };
}

function assertExportJob(value: unknown, expectedOrganizationId: string): OrganizationExportJob {
  const job = validateApiResponse(organizationExportJobSchema, value);
  if (job.organizationId !== expectedOrganizationId) {
    throw new Error("Export job organization mismatch.");
  }
  if (job.status === "READY" && (!job.readyAt || !job.expiresAt)) {
    throw new Error("Export readiness metadata is incomplete.");
  }
  if (job.status === "CANCELLED" && !job.cancelledAt) {
    throw new Error("Export cancellation was not confirmed.");
  }
  if (job.status === "FAILED" && !job.failureReason) {
    throw new Error("Export failure details are missing.");
  }
  return job;
}

function assertStepUpState(value: unknown, expectedOrganizationId: string): OrganizationStepUpState {
  const state = validateApiResponse(organizationStepUpStateSchema, value);
  if (state.organizationId !== expectedOrganizationId || state.action !== "organization.archive") {
    throw new Error("Step-up authorization scope mismatch.");
  }
  return state;
}

/**
 * Fetches authoritative server-side archival preflight state for an organization.
 * Legacy localStorage keys (earnproof.organization-exports.*,
 * earnproof.organization-archival-reauth.*) are never read or migrated.
 */
export async function getArchivalPreflight(
  token: string,
  organizationId: string,
  signal?: AbortSignal,
): Promise<OrganizationArchivalPreflight> {
  const response = validateApiResponse(
    organizationArchivalPreflightSchema,
    await apiClient<unknown>({
      path: `${orgPath(organizationId)}/archival/preflight`,
      method: "GET",
      headers: requireAuthHeaders(token),
      signal,
      skipCoalescing: true,
    }),
  );

  if (response.organizationId !== organizationId) {
    throw new Error("Archival preflight organization mismatch.");
  }
  if (response.blockers.length > 0 && response.eligible) {
    throw new Error("Inconsistent archival preflight state.");
  }

  const latestExport = response.latestExport
    ? assertExportJob(response.latestExport, organizationId)
    : null;
  const stepUp = response.stepUp ? assertStepUpState(response.stepUp, organizationId) : null;

  return {
    ...response,
    latestExport,
    stepUp,
  };
}

/**
 * Starts a server-side organization archival export job with an Idempotency-Key.
 * Never fabricates READY status locally.
 */
export async function createExportJob(
  token: string,
  organizationId: string,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<OrganizationExportJob> {
  if (!idempotencyKey || !idempotencyKey.trim()) {
    throw new Error("An idempotency key is required to request an export.");
  }
  const response = await apiClient<unknown>({
    path: `${orgPath(organizationId)}/exports`,
    method: "POST",
    headers: {
      ...requireAuthHeaders(token),
      "Idempotency-Key": idempotencyKey,
    },
    signal,
  });
  return assertExportJob(response, organizationId);
}

/**
 * Polls authoritative progress and expiry for an existing export job.
 */
export async function getExportJob(
  token: string,
  organizationId: string,
  exportId: string,
  signal?: AbortSignal,
): Promise<OrganizationExportJob> {
  const response = await apiClient<unknown>({
    path: `${orgPath(organizationId)}/exports/${encodeURIComponent(exportId)}`,
    method: "GET",
    headers: requireAuthHeaders(token),
    signal,
    skipCoalescing: true,
  });
  const job = assertExportJob(response, organizationId);
  if (job.id !== exportId) {
    throw new Error("Export job identifier mismatch.");
  }
  return job;
}

/**
 * Cancels an in-progress export job using If-Match optimistic concurrency.
 */
export async function cancelExportJob(
  token: string,
  organizationId: string,
  job: OrganizationExportJob,
  signal?: AbortSignal,
): Promise<OrganizationExportJob> {
  if (job.organizationId !== organizationId) {
    throw new Error("Export job organization mismatch.");
  }
  if (!isExportInProgress(job.status)) {
    throw new Error("Only queued or processing export jobs can be cancelled.");
  }

  const response = await apiClient<unknown>({
    path: `${orgPath(organizationId)}/exports/${encodeURIComponent(job.id)}/cancel`,
    method: "POST",
    headers: {
      ...requireAuthHeaders(token),
      ...ifMatch(job.version),
    },
    signal,
  });

  const cancelled = assertExportJob(response, organizationId);
  if (cancelled.id !== job.id || cancelled.version <= job.version || cancelled.status !== "CANCELLED") {
    throw new Error("Export cancellation was not confirmed.");
  }
  return cancelled;
}

/**
 * Requests a short-lived server download URL for a READY, unexpired export.
 * Fails closed when the export is expired, non-READY, or belongs to another org.
 */
export async function requestExportDownload(
  token: string,
  organizationId: string,
  job: OrganizationExportJob,
  signal?: AbortSignal,
  now: number = Date.now(),
): Promise<OrganizationExportDownload> {
  if (!isExportDownloadable(job, organizationId, now)) {
    throw new Error("Export is expired or not ready for download.");
  }

  const download = validateApiResponse(
    organizationExportDownloadSchema,
    await apiClient<unknown>({
      path: `${orgPath(organizationId)}/exports/${encodeURIComponent(job.id)}/download`,
      method: "POST",
      headers: requireAuthHeaders(token),
      signal,
    }),
  );

  if (download.organizationId !== organizationId || download.exportId !== job.id) {
    throw new Error("Export download scope mismatch.");
  }
  if (!isSafeDownloadUrl(download.downloadUrl)) {
    throw new Error("Export download URL was rejected.");
  }

  const downloadExpiresMs = Date.parse(download.expiresAt);
  const jobExpiresMs = Date.parse(job.expiresAt!);
  if (!Number.isFinite(downloadExpiresMs) || now >= downloadExpiresMs || downloadExpiresMs > jobExpiresMs) {
    throw new Error("Export download link is expired or exceeds export retention.");
  }

  return download;
}

/**
 * Requests a single-use server step-up challenge bound to the organization,
 * action, wallet address, and Stellar network.
 */
export async function createStepUpChallenge(
  token: string,
  organizationId: string,
  walletAddress: string,
  signal?: AbortSignal,
  now: number = Date.now(),
): Promise<OrganizationStepUpChallenge> {
  stellarWalletAddressSchema.parse(walletAddress);

  const challenge = validateApiResponse(
    organizationStepUpChallengeSchema,
    await apiClient<unknown>({
      path: `${orgPath(organizationId)}/archival/step-up/challenges`,
      method: "POST",
      headers: requireAuthHeaders(token),
      signal,
    }),
  );

  if (
    challenge.organizationId !== organizationId ||
    challenge.action !== "organization.archive" ||
    challenge.network !== appConfig.stellarNetwork ||
    challenge.walletAddress !== walletAddress ||
    now >= Date.parse(challenge.expiresAt) ||
    challenge.message !== stepUpChallengeMessage(challenge)
  ) {
    throw new Error("Invalid or expired step-up challenge.");
  }

  return challenge;
}

/**
 * Submits a signed step-up challenge for server verification. Signatures stay
 * in short-lived function scope and are never persisted.
 */
export async function verifyStepUpChallenge(
  token: string,
  organizationId: string,
  challenge: OrganizationStepUpChallenge,
  signature: string,
  signal?: AbortSignal,
  now: number = Date.now(),
): Promise<OrganizationStepUpState> {
  if (
    challenge.organizationId !== organizationId ||
    challenge.action !== "organization.archive" ||
    challenge.network !== appConfig.stellarNetwork ||
    now >= Date.parse(challenge.expiresAt) ||
    challenge.message !== stepUpChallengeMessage(challenge)
  ) {
    throw new Error("Invalid or expired step-up challenge.");
  }
  if (!signature || !signature.trim()) {
    throw new Error("A wallet signature is required for step-up authorization.");
  }

  const state = assertStepUpState(
    await apiClient<unknown>({
      path: `${orgPath(organizationId)}/archival/step-up/verify`,
      method: "POST",
      headers: requireAuthHeaders(token),
      body: JSON.stringify({
        challengeId: challenge.id,
        signature,
        network: challenge.network,
      }),
      signal,
    }),
    organizationId,
  );

  if (now >= Date.parse(state.expiresAt)) {
    throw new Error("Step-up authorization has expired.");
  }

  return state;
}

/**
 * Submits organization archival with optimistic concurrency (If-Match),
 * server-verified export job ID, server-verified step-up grant ID, and exact
 * typed confirmation.
 */
export async function submitOrganizationArchival(
  token: string,
  organizationId: string,
  params: {
    organizationVersion: number;
    organizationName: string;
    exportJob: OrganizationExportJob | null;
    stepUp: OrganizationStepUpState | null;
    typedConfirmation: string;
  },
  signal?: AbortSignal,
  now: number = Date.now(),
): Promise<OrganizationArchiveResult> {
  if (!Number.isInteger(params.organizationVersion) || params.organizationVersion <= 0) {
    throw new Error("Organization version is missing. Refresh archival preflight.");
  }
  if (!isTypedConfirmationValid(params.typedConfirmation, params.organizationName)) {
    throw new Error("Typed confirmation does not match the organization name.");
  }
  if (!isExportDownloadable(params.exportJob, organizationId, now)) {
    throw new Error("An unexpired READY export is required before archiving.");
  }
  if (!isStepUpValid(params.stepUp, organizationId, now)) {
    throw new Error("Valid step-up authorization is required before archiving.");
  }

  const result = validateApiResponse(
    organizationArchiveResultSchema,
    await apiClient<unknown>({
      path: `${orgPath(organizationId)}/archive`,
      method: "POST",
      headers: {
        ...requireAuthHeaders(token),
        ...ifMatch(params.organizationVersion),
      },
      body: JSON.stringify({
        exportJobId: params.exportJob.id,
        stepUpGrantId: params.stepUp.grantId,
        typedConfirmation: params.typedConfirmation,
      }),
      signal,
    }),
  );

  if (result.organization.id !== organizationId || result.organization.status !== "REVOKED") {
    throw new Error("Organization archival was not confirmed.");
  }

  return result;
}
