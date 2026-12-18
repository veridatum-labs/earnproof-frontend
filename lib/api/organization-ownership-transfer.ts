/**
 * Organization ownership transfer impact preview (#438).
 * =========================================================================
 *
 * Transferring organization ownership is one of the highest-blast-radius
 * actions in the product, so it is never confirmed from memory: the
 * server generates an impact preview from *fresh* state and the UI
 * renders exactly that. Three guarantees drive this module:
 *
 *   1. **Preview never transfers.** There is deliberately no function
 *      here that performs a transfer. The preview summarizes affected
 *      approvals, billing, recovery, integrations, keys, legal holds,
 *      and pending operations, and names every blocker; confirmation
 *      (elsewhere) must re-validate against the server.
 *   2. **Fresh or useless.** A preview carries `generatedAt` and a
 *      short `expiresAt`. A stale preview, a preview for another
 *      organization, or one whose state version no longer matches the
 *      server cannot be confirmed from — the UI must regenerate.
 *   3. **Blockers fail closed.** Legal holds, a target who is not an
 *      eligible member, self-transfer, pending destructive operations,
 *      and unacknowledged billing/recovery changes all block
 *      confirmation deterministically, with reasons shown.
 *
 * This module is the client-side readiness layer plus the forward API
 * contract (`/organizations/{id}/ownership-transfer/preview`),
 * following the `apiClient`/`bearer`/`retryRead` conventions of the
 * other policy modules. The server remains the only authority.
 */

import { apiClient, bearer, retryRead } from "@/lib/api/client";

export const OWNERSHIP_TRANSFER_PREVIEW_SCHEMA_VERSION = 1;

/** A preview is confirmable for at most 10 minutes. */
export const PREVIEW_TTL_MS = 10 * 60 * 1000;

export const IMPACT_CATEGORIES = [
  "approvals",
  "billing",
  "recovery",
  "integrations",
  "keys",
  "legal-holds",
  "pending-operations",
] as const;

export type ImpactCategory = (typeof IMPACT_CATEGORIES)[number];

export type ImpactItem = {
  category: ImpactCategory;
  /** Count of affected records; never record payloads. */
  count: number;
  summary: string;
  /** True when this item prevents confirmation until resolved/acknowledged. */
  blocking: boolean;
  /** True when the owner must explicitly acknowledge this effect. */
  requiresAcknowledgement?: boolean;
};

export type OwnershipTransferPreview = {
  schemaVersion: number;
  organizationId: string;
  currentOwnerId: string;
  targetOwnerId: string;
  /** Server state version the preview was generated from. */
  stateVersion: number;
  generatedAt: string;
  expiresAt: string;
  items: ImpactItem[];
};

export type PreviewIssue = {
  field: string;
  message: string;
  severity: "error" | "warning";
};

export function isImpactCategory(value: unknown): value is ImpactCategory {
  return (
    typeof value === "string" && (IMPACT_CATEGORIES as readonly string[]).includes(value)
  );
}

export function previewIsFresh(
  preview: OwnershipTransferPreview,
  now: Date = new Date(),
): boolean {
  const generated = Date.parse(preview.generatedAt);
  const expires = Date.parse(preview.expiresAt);
  if (Number.isNaN(generated) || Number.isNaN(expires)) return false;
  const t = now.getTime();
  // Exact expiry instant is already stale; a future-dated preview is
  // never trusted either.
  return generated <= t && t < expires && expires - generated <= PREVIEW_TTL_MS;
}

export type TransferReadiness = {
  ready: boolean;
  blockers: string[];
  acknowledgementsRequired: ImpactCategory[];
};

/**
 * Whether a preview may be confirmed from. Every check fails closed:
 * stale preview, wrong organization, self-transfer, ineligible target,
 * state-version drift, blocking items, and missing acknowledgements.
 */
export function evaluateTransferReadiness(args: {
  preview: OwnershipTransferPreview;
  organizationId: string;
  actorId: string;
  actorIsCurrentOwner: boolean;
  targetIsEligibleMember: boolean;
  currentStateVersion: number;
  acknowledgedCategories?: readonly ImpactCategory[];
  now?: Date;
}): TransferReadiness {
  const now = args.now ?? new Date();
  const { preview } = args;
  const blockers: string[] = [];

  if (preview.schemaVersion !== OWNERSHIP_TRANSFER_PREVIEW_SCHEMA_VERSION) {
    blockers.push("This preview uses an unsupported format. Regenerate it.");
  }
  if (preview.organizationId !== args.organizationId) {
    blockers.push("This preview was generated for a different organization.");
  }
  if (!args.actorIsCurrentOwner || args.actorId !== preview.currentOwnerId) {
    blockers.push("Only the current owner can transfer ownership.");
  }
  if (preview.targetOwnerId === preview.currentOwnerId) {
    blockers.push("Ownership cannot be transferred to the current owner.");
  }
  if (!args.targetIsEligibleMember) {
    blockers.push("The target must be an eligible member of this organization.");
  }
  if (!previewIsFresh(preview, now)) {
    blockers.push("This preview is stale. Regenerate it from fresh server state.");
  }
  if (preview.stateVersion !== args.currentStateVersion) {
    blockers.push(
      "Organization state changed since this preview was generated. Regenerate it.",
    );
  }

  const acknowledged = new Set(args.acknowledgedCategories ?? []);
  const acknowledgementsRequired: ImpactCategory[] = [];
  for (const item of preview.items) {
    if (item.blocking) {
      blockers.push(item.summary);
    }
    if (item.requiresAcknowledgement && !acknowledged.has(item.category)) {
      acknowledgementsRequired.push(item.category);
    }
  }
  if (acknowledgementsRequired.length > 0) {
    blockers.push(
      `Acknowledge the ${acknowledgementsRequired.join(", ")} impact before confirming.`,
    );
  }

  return { ready: blockers.length === 0, blockers, acknowledgementsRequired };
}

/** Deterministic per-category totals for display, in category order. */
export function summarizePreview(
  preview: OwnershipTransferPreview,
): Array<{ category: ImpactCategory; count: number; blocking: boolean }> {
  return IMPACT_CATEGORIES.map((category) => {
    const items = preview.items.filter((item) => item.category === category);
    return {
      category,
      count: items.reduce((sum, item) => sum + item.count, 0),
      blocking: items.some((item) => item.blocking),
    };
  });
}

/**
 * Shape guard for a server preview. Rejects unknown categories,
 * negative or non-integer counts, and any item smuggling record
 * payloads beyond the summary contract.
 */
export function isWellFormedOwnershipTransferPreview(
  value: unknown,
): value is OwnershipTransferPreview {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<OwnershipTransferPreview>;
  if (candidate.schemaVersion !== OWNERSHIP_TRANSFER_PREVIEW_SCHEMA_VERSION) return false;
  if (typeof candidate.organizationId !== "string") return false;
  if (typeof candidate.currentOwnerId !== "string") return false;
  if (typeof candidate.targetOwnerId !== "string") return false;
  if (!Number.isInteger(candidate.stateVersion)) return false;
  if (typeof candidate.generatedAt !== "string" || Number.isNaN(Date.parse(candidate.generatedAt))) {
    return false;
  }
  if (typeof candidate.expiresAt !== "string" || Number.isNaN(Date.parse(candidate.expiresAt))) {
    return false;
  }
  if (!Array.isArray(candidate.items)) return false;
  for (const item of candidate.items as Array<Partial<ImpactItem>>) {
    if (!item || typeof item !== "object") return false;
    if (!isImpactCategory(item.category)) return false;
    if (!Number.isInteger(item.count) || (item.count as number) < 0) return false;
    if (typeof item.summary !== "string") return false;
    if (typeof item.blocking !== "boolean") return false;
    const keys = Object.keys(item);
    const allowed = ["category", "count", "summary", "blocking", "requiresAcknowledgement"];
    if (keys.some((key) => !allowed.includes(key))) return false;
  }
  return true;
}

function previewPath(organizationId: string): string {
  return `/organizations/${encodeURIComponent(organizationId)}/ownership-transfer/preview`;
}

/**
 * Requests a fresh impact preview from the server. This is a read: it
 * never performs, schedules, or partially applies a transfer.
 */
export async function fetchOwnershipTransferPreview(
  token: string,
  organizationId: string,
  targetOwnerId: string,
  signal: AbortSignal,
): Promise<OwnershipTransferPreview> {
  return retryRead(async (innerSignal) => {
    const preview = await apiClient<unknown>({
      path: previewPath(organizationId),
      method: "POST",
      headers: bearer(token),
      body: JSON.stringify({ targetOwnerId }),
      signal: innerSignal,
    });
    if (!isWellFormedOwnershipTransferPreview(preview)) {
      throw new Error("The ownership transfer preview response was malformed.");
    }
    if (preview.organizationId !== organizationId) {
      throw new Error("The ownership transfer preview was for a different organization.");
    }
    return preview;
  }, signal);
}

export type OwnershipTransferViewerRole = "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";

/** UX gating only; the server remains the authority. */
export function canPreviewOwnershipTransfer(
  role: OwnershipTransferViewerRole | null | undefined,
): boolean {
  return role === "OWNER";
}

/** Synthetic fixture for local development and tests only. */
export function sampleOwnershipTransferPreview(
  overrides: Partial<OwnershipTransferPreview> = {},
): OwnershipTransferPreview {
  return {
    schemaVersion: OWNERSHIP_TRANSFER_PREVIEW_SCHEMA_VERSION,
    organizationId: "org-1",
    currentOwnerId: "member-owner",
    targetOwnerId: "member-successor",
    stateVersion: 7,
    generatedAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2026-01-01T00:10:00.000Z",
    items: [
      {
        category: "approvals",
        count: 3,
        summary: "3 pending approvals will move to the new owner.",
        blocking: false,
      },
      {
        category: "billing",
        count: 1,
        summary: "Billing contact and payment method ownership will change.",
        blocking: false,
        requiresAcknowledgement: true,
      },
      {
        category: "recovery",
        count: 1,
        summary: "Account recovery will route to the new owner.",
        blocking: false,
        requiresAcknowledgement: true,
      },
      {
        category: "integrations",
        count: 2,
        summary: "2 integrations are authorized by the current owner.",
        blocking: false,
      },
      {
        category: "keys",
        count: 4,
        summary: "4 API keys remain active and will be re-attributed.",
        blocking: false,
      },
      {
        category: "legal-holds",
        count: 0,
        summary: "No legal holds affect this organization.",
        blocking: false,
      },
      {
        category: "pending-operations",
        count: 0,
        summary: "No pending operations block the transfer.",
        blocking: false,
      },
    ],
    ...overrides,
  };
}
