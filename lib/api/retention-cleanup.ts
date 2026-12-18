/**
 * Retention cleanup preview (#439).
 * =========================================================================
 *
 * Before authorized cleanup deletes anything, an admin reviews a
 * preview: record classes, cutoff boundaries, legal-hold exclusions,
 * estimated counts, and irreversible effects. Three guarantees drive
 * this module:
 *
 *   1. **Tenant-scoped, counts only.** A preview belongs to one
 *      organization and contains estimated counts and cutoff metadata
 *      — never record payloads, deleted or otherwise. The shape guard
 *      rejects any field beyond the summary contract.
 *   2. **Legal holds always win.** Records under legal hold are
 *      excluded from eligibility no matter how old they are, and the
 *      preview states the exclusion explicitly per record class.
 *   3. **Policy-bound and short-lived.** A preview is bound to the
 *      retention policy version it was generated under and expires
 *      quickly. If the policy changes, the preview cannot be reused —
 *      cleanup must be re-previewed under the new policy.
 *
 * Cutoff semantics are exact: a record is eligible only when it is
 * strictly older than its class cutoff. A record exactly at the
 * cutoff is retained.
 *
 * This module is the client-side readiness layer plus the forward API
 * contract (`/organizations/{id}/retention/cleanup-preview`),
 * following the `apiClient`/`bearer`/`retryRead` conventions of the
 * other policy modules. The server remains the only authority, and
 * nothing here performs deletion.
 */

import { apiClient, bearer, retryRead } from "@/lib/api/client";

export const RETENTION_CLEANUP_PREVIEW_SCHEMA_VERSION = 1;

/** A preview is usable for at most 15 minutes. */
export const PREVIEW_TTL_MS = 15 * 60 * 1000;

export const RECORD_CLASSES = [
  "proofs",
  "personal-data",
  "audit-logs",
  "payment-records",
  "exports",
  "backups",
] as const;

export type RecordClass = (typeof RECORD_CLASSES)[number];

export function isRecordClass(value: unknown): value is RecordClass {
  return (
    typeof value === "string" && (RECORD_CLASSES as readonly string[]).includes(value)
  );
}

export type RecordClassPreview = {
  recordClass: RecordClass;
  /** Records strictly older than this instant are eligible. */
  cutoffAt: string;
  /** Retention window in days that produced the cutoff. */
  retentionDays: number;
  estimatedEligibleCount: number;
  /** Records past cutoff but excluded by legal hold. */
  legalHoldExcludedCount: number;
  /** Records retained because they are at/after the cutoff. */
  retainedCount: number;
  /** Plain-language irreversible effect of cleaning this class. */
  irreversibleEffect: string;
};

export type RetentionCleanupPreview = {
  schemaVersion: number;
  organizationId: string;
  /** Retention policy version this preview was generated under. */
  policyVersion: number;
  generatedAt: string;
  expiresAt: string;
  classes: RecordClassPreview[];
};

export type CleanupReadiness = {
  ready: boolean;
  blockers: string[];
  totalEligible: number;
  totalLegalHoldExcluded: number;
};

/** Exact cutoff semantics: strictly older than cutoff is eligible. */
export function isRecordEligible(recordCreatedAt: string, cutoffAt: string): boolean {
  const created = Date.parse(recordCreatedAt);
  const cutoff = Date.parse(cutoffAt);
  if (Number.isNaN(created) || Number.isNaN(cutoff)) return false;
  return created < cutoff;
}

export function previewIsUsable(
  preview: RetentionCleanupPreview,
  now: Date = new Date(),
): boolean {
  const generated = Date.parse(preview.generatedAt);
  const expires = Date.parse(preview.expiresAt);
  if (Number.isNaN(generated) || Number.isNaN(expires)) return false;
  const t = now.getTime();
  return generated <= t && t < expires && expires - generated <= PREVIEW_TTL_MS;
}

/**
 * Whether cleanup may proceed from this preview. Fails closed on
 * stale preview, wrong organization, policy-version drift (preview
 * cannot be reused after a policy change), non-admin actor, and
 * unacknowledged irreversible effects.
 */
export function evaluateCleanupReadiness(args: {
  preview: RetentionCleanupPreview;
  organizationId: string;
  actorIsAdmin: boolean;
  currentPolicyVersion: number;
  acknowledgedIrreversibleEffects: boolean;
  now?: Date;
}): CleanupReadiness {
  const now = args.now ?? new Date();
  const { preview } = args;
  const blockers: string[] = [];

  if (preview.schemaVersion !== RETENTION_CLEANUP_PREVIEW_SCHEMA_VERSION) {
    blockers.push("This preview uses an unsupported format. Regenerate it.");
  }
  if (preview.organizationId !== args.organizationId) {
    blockers.push("This preview was generated for a different organization.");
  }
  if (!args.actorIsAdmin) {
    blockers.push("Only an organization admin can authorize retention cleanup.");
  }
  if (!previewIsUsable(preview, now)) {
    blockers.push("This preview is stale. Regenerate it before authorizing cleanup.");
  }
  if (preview.policyVersion !== args.currentPolicyVersion) {
    blockers.push(
      "The retention policy changed since this preview was generated. It cannot be reused; regenerate it.",
    );
  }
  if (!args.acknowledgedIrreversibleEffects) {
    blockers.push("Acknowledge the irreversible effects before authorizing cleanup.");
  }

  const totalEligible = preview.classes.reduce(
    (sum, entry) => sum + entry.estimatedEligibleCount,
    0,
  );
  const totalLegalHoldExcluded = preview.classes.reduce(
    (sum, entry) => sum + entry.legalHoldExcludedCount,
    0,
  );
  if (totalEligible === 0) {
    blockers.push("Nothing is eligible for cleanup in this preview.");
  }

  return {
    ready: blockers.length === 0,
    blockers,
    totalEligible,
    totalLegalHoldExcluded,
  };
}

/**
 * Local eligibility estimate from record metadata (timestamps and hold
 * flags only — never payloads). Legal-held records are excluded even
 * when past cutoff; records exactly at the cutoff are retained.
 */
export function estimateClassEligibility(args: {
  recordClass: RecordClass;
  cutoffAt: string;
  records: ReadonlyArray<{ createdAt: string; legalHold?: boolean }>;
}): { estimatedEligibleCount: number; legalHoldExcludedCount: number; retainedCount: number } {
  let estimatedEligibleCount = 0;
  let legalHoldExcludedCount = 0;
  let retainedCount = 0;
  for (const record of args.records) {
    if (!isRecordEligible(record.createdAt, args.cutoffAt)) {
      retainedCount += 1;
    } else if (record.legalHold) {
      legalHoldExcludedCount += 1;
    } else {
      estimatedEligibleCount += 1;
    }
  }
  return { estimatedEligibleCount, legalHoldExcludedCount, retainedCount };
}

/**
 * Shape guard. Rejects unknown record classes, negative or
 * non-integer counts, duplicate classes, and any field beyond the
 * counts-only contract — a preview must never carry record payloads.
 */
export function isWellFormedRetentionCleanupPreview(
  value: unknown,
): value is RetentionCleanupPreview {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<RetentionCleanupPreview>;
  if (candidate.schemaVersion !== RETENTION_CLEANUP_PREVIEW_SCHEMA_VERSION) return false;
  if (typeof candidate.organizationId !== "string") return false;
  if (!Number.isInteger(candidate.policyVersion)) return false;
  if (typeof candidate.generatedAt !== "string" || Number.isNaN(Date.parse(candidate.generatedAt))) {
    return false;
  }
  if (typeof candidate.expiresAt !== "string" || Number.isNaN(Date.parse(candidate.expiresAt))) {
    return false;
  }
  if (!Array.isArray(candidate.classes)) return false;
  const seen = new Set<string>();
  const allowed = [
    "recordClass",
    "cutoffAt",
    "retentionDays",
    "estimatedEligibleCount",
    "legalHoldExcludedCount",
    "retainedCount",
    "irreversibleEffect",
  ];
  for (const entry of candidate.classes as Array<Partial<RecordClassPreview>>) {
    if (!entry || typeof entry !== "object") return false;
    if (!isRecordClass(entry.recordClass)) return false;
    if (seen.has(entry.recordClass)) return false;
    seen.add(entry.recordClass);
    if (typeof entry.cutoffAt !== "string" || Number.isNaN(Date.parse(entry.cutoffAt))) {
      return false;
    }
    if (!Number.isInteger(entry.retentionDays) || (entry.retentionDays as number) < 0) {
      return false;
    }
    for (const count of [
      entry.estimatedEligibleCount,
      entry.legalHoldExcludedCount,
      entry.retainedCount,
    ]) {
      if (!Number.isInteger(count) || (count as number) < 0) return false;
    }
    if (typeof entry.irreversibleEffect !== "string") return false;
    if (Object.keys(entry).some((key) => !allowed.includes(key))) return false;
  }
  return true;
}

function cleanupPreviewPath(organizationId: string): string {
  return `/organizations/${encodeURIComponent(organizationId)}/retention/cleanup-preview`;
}

/**
 * Requests a fresh cleanup preview from the server. This is a read:
 * it never deletes, schedules, or partially applies cleanup.
 */
export async function fetchRetentionCleanupPreview(
  token: string,
  organizationId: string,
  signal: AbortSignal,
): Promise<RetentionCleanupPreview> {
  return retryRead(async (innerSignal) => {
    const preview = await apiClient<unknown>({
      path: cleanupPreviewPath(organizationId),
      method: "POST",
      headers: bearer(token),
      signal: innerSignal,
    });
    if (!isWellFormedRetentionCleanupPreview(preview)) {
      throw new Error("The retention cleanup preview response was malformed.");
    }
    if (preview.organizationId !== organizationId) {
      throw new Error("The retention cleanup preview was for a different organization.");
    }
    return preview;
  }, signal);
}

export const RETENTION_MANAGEMENT_ROLES = ["OWNER", "ADMIN"] as const;

export type RetentionViewerRole = "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";

/** UX gating only; the server remains the authority. */
export function canManageRetentionCleanup(
  role: RetentionViewerRole | null | undefined,
): boolean {
  return (
    role !== null &&
    role !== undefined &&
    (RETENTION_MANAGEMENT_ROLES as readonly string[]).includes(role)
  );
}

/** Synthetic fixture for local development and tests only. */
export function sampleRetentionCleanupPreview(
  overrides: Partial<RetentionCleanupPreview> = {},
): RetentionCleanupPreview {
  return {
    schemaVersion: RETENTION_CLEANUP_PREVIEW_SCHEMA_VERSION,
    organizationId: "org-1",
    policyVersion: 3,
    generatedAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2026-01-01T00:15:00.000Z",
    classes: [
      {
        recordClass: "exports",
        cutoffAt: "2025-10-03T00:00:00.000Z",
        retentionDays: 90,
        estimatedEligibleCount: 120,
        legalHoldExcludedCount: 2,
        retainedCount: 45,
        irreversibleEffect: "Export files past the cutoff are permanently deleted.",
      },
      {
        recordClass: "audit-logs",
        cutoffAt: "2025-01-01T00:00:00.000Z",
        retentionDays: 365,
        estimatedEligibleCount: 0,
        legalHoldExcludedCount: 5,
        retainedCount: 900,
        irreversibleEffect: "Audit log entries past the cutoff are permanently deleted.",
      },
      {
        recordClass: "personal-data",
        cutoffAt: "2024-01-01T00:00:00.000Z",
        retentionDays: 730,
        estimatedEligibleCount: 8,
        legalHoldExcludedCount: 0,
        retainedCount: 300,
        irreversibleEffect:
          "Personal data past the cutoff is permanently erased and cannot be restored.",
      },
    ],
    ...overrides,
  };
}
