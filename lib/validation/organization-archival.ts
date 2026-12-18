import { z } from "zod";

/**
 * Legacy helper window retained for pure timestamp checks. Production archival
 * step-up authorization uses server-issued OrganizationStepUpState.expiresAt
 * checked via isStepUpValid().
 */
export const RECENT_AUTH_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

export function isAuthRecent(verifiedAt: string | null, now: number = Date.now()): boolean {
  if (!verifiedAt) {
    return false;
  }
  const verifiedMs = Date.parse(verifiedAt);
  if (!Number.isFinite(verifiedMs) || verifiedMs > now) {
    return false;
  }
  return now - verifiedMs <= RECENT_AUTH_WINDOW_MS;
}

/**
 * Typed confirmation requires an exact, case-sensitive match to the
 * organization's current name.
 */
export function isTypedConfirmationValid(typedValue: string, organizationName: string): boolean {
  return organizationName.length > 0 && typedValue === organizationName;
}

export const EXPORT_RETENTION_DAYS = 30;

export const EXPORT_STATUSES = [
  "QUEUED",
  "PROCESSING",
  "READY",
  "FAILED",
  "EXPIRED",
  "CANCELLED",
] as const;

export type ExportStatus = (typeof EXPORT_STATUSES)[number];

export const ARCHIVAL_BLOCKER_KINDS = [
  "ACTIVE_ISSUER",
  "ACTIVE_WEBHOOK",
  "PENDING_APPROVAL",
  "ACTIVE_API_KEY",
] as const;

export type ArchivalBlockerKind = (typeof ARCHIVAL_BLOCKER_KINDS)[number];

export const stellarWalletAddressSchema = z.string().regex(/^G[A-Z2-7]{55}$/);
export const stellarNetworkSchema = z.enum(["testnet", "public"]);

export const archivalBlockerSchema = z.object({
  kind: z.enum(ARCHIVAL_BLOCKER_KINDS),
  id: z.string().min(1),
  label: z.string().min(1),
});

export type ArchivalBlocker = z.infer<typeof archivalBlockerSchema>;

export const organizationExportJobSchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1),
  status: z.enum(EXPORT_STATUSES),
  version: z.number().int().positive(),
  progressPercent: z.number().int().min(0).max(100),
  stage: z.string().min(1).nullable(),
  requestedAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  readyAt: z.iso.datetime().nullable(),
  expiresAt: z.iso.datetime().nullable(),
  cancelledAt: z.iso.datetime().nullable(),
  failureReason: z.string().min(1).nullable(),
  auditRef: z.string().min(1),
});

export type OrganizationExportJob = z.infer<typeof organizationExportJobSchema>;

export const organizationExportDownloadSchema = z.object({
  exportId: z.string().min(1),
  organizationId: z.string().min(1),
  downloadUrl: z.string().min(1),
  expiresAt: z.iso.datetime(),
  sha256: z.string().regex(/^[a-fA-F0-9]{64}$/),
  contentType: z.string().min(1),
  byteSize: z.number().int().nonnegative(),
  auditRef: z.string().min(1),
});

export type OrganizationExportDownload = z.infer<typeof organizationExportDownloadSchema>;

export const organizationStepUpStateSchema = z.object({
  grantId: z.string().min(1),
  organizationId: z.string().min(1),
  action: z.literal("organization.archive"),
  verifiedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  auditRef: z.string().min(1),
});

export type OrganizationStepUpState = z.infer<typeof organizationStepUpStateSchema>;

export const organizationStepUpChallengeSchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1),
  action: z.literal("organization.archive"),
  walletAddress: stellarWalletAddressSchema,
  network: stellarNetworkSchema,
  message: z.string().min(1),
  expiresAt: z.iso.datetime(),
});

export type OrganizationStepUpChallenge = z.infer<typeof organizationStepUpChallengeSchema>;

export const organizationArchivalPreflightSchema = z.object({
  organizationId: z.string().min(1),
  organizationVersion: z.number().int().positive(),
  eligible: z.boolean(),
  blockers: z.array(archivalBlockerSchema),
  latestExport: organizationExportJobSchema.nullable(),
  stepUp: organizationStepUpStateSchema.nullable(),
  retentionDays: z.number().int().positive(),
  auditRef: z.string().min(1),
  checkedAt: z.iso.datetime(),
});

export type OrganizationArchivalPreflight = z.infer<typeof organizationArchivalPreflightSchema>;

export const organizationArchiveResultSchema = z.object({
  organization: z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    slug: z.string().min(1),
    website: z.string().nullable().optional(),
    status: z.enum(["ACTIVE", "PENDING", "SUSPENDED", "REVOKED", "DELETED"]),
  }),
  auditRef: z.string().min(1),
  archivedAt: z.iso.datetime(),
});

export type OrganizationArchiveResult = z.infer<typeof organizationArchiveResultSchema>;

export const organizationExportRequestSchema = z.object({
  organizationId: z.string().min(1, "An organization is required"),
});

export type OrganizationExportRequest = z.infer<typeof organizationExportRequestSchema>;

export function isExportInProgress(status: ExportStatus): boolean {
  return status === "QUEUED" || status === "PROCESSING";
}

/**
 * Exact boundary: an export is expired when status === "EXPIRED" or
 * now >= Date.parse(expiresAt).
 */
export function isExportExpired(
  job: Pick<OrganizationExportJob, "status" | "expiresAt"> | null,
  now: number = Date.now(),
): boolean {
  if (!job) {
    return false;
  }
  if (job.status === "EXPIRED") {
    return true;
  }
  if (!job.expiresAt) {
    return false;
  }
  const expiresMs = Date.parse(job.expiresAt);
  return !Number.isFinite(expiresMs) || now >= expiresMs;
}

/**
 * Exact boundary: an export is downloadable and satisfies archival readiness
 * only when it belongs to the expected organization, has status READY with
 * server timestamps, and now < Date.parse(expiresAt).
 */
export function isExportDownloadable(
  job: OrganizationExportJob | null,
  organizationId: string,
  now: number = Date.now(),
): job is OrganizationExportJob {
  if (!job || job.organizationId !== organizationId) {
    return false;
  }
  if (job.status !== "READY" || !job.readyAt || !job.expiresAt) {
    return false;
  }
  const expiresMs = Date.parse(job.expiresAt);
  return Number.isFinite(expiresMs) && now < expiresMs;
}

/**
 * Exact boundary: server-issued step-up authorization is valid only when bound
 * to the expected organization and action, verifiedAt <= now, and
 * now < Date.parse(expiresAt).
 */
export function isStepUpValid(
  stepUp: OrganizationStepUpState | null,
  organizationId: string,
  now: number = Date.now(),
): stepUp is OrganizationStepUpState {
  if (!stepUp || stepUp.organizationId !== organizationId || stepUp.action !== "organization.archive") {
    return false;
  }
  const verifiedMs = Date.parse(stepUp.verifiedAt);
  const expiresMs = Date.parse(stepUp.expiresAt);
  return Number.isFinite(verifiedMs) && Number.isFinite(expiresMs) && verifiedMs <= now && now < expiresMs;
}

/**
 * Allows only https:// URLs or same-origin absolute paths (rejecting
 * protocol-relative //, javascript:, data:, and plain http:// URLs).
 */
export function isSafeDownloadUrl(rawUrl: string): boolean {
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
 * Canonical signing payload for organization archival step-up challenges.
 * Key order is fixed so both client and server agree on the exact signed text.
 */
export function stepUpChallengeMessage(
  challenge: Omit<OrganizationStepUpChallenge, "message">,
): string {
  return JSON.stringify({
    purpose: "earnproof.organization-archival-step-up.v1",
    organizationId: challenge.organizationId,
    action: challenge.action,
    network: challenge.network,
    walletAddress: challenge.walletAddress,
    challengeId: challenge.id,
    expiresAt: challenge.expiresAt,
  });
}
