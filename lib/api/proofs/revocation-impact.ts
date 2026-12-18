/**
 * Proof revocation impact preview (#443).
 *
 * Shows dependent disclosures, offline bundles, webhooks, checkpoints,
 * disputes, and integrations affected by a proposed revocation, before
 * the revocation is requested. The preview is advisory only: it cannot
 * substitute for server authorization, and `requiresServerAuthorization`
 * is always true.
 *
 * Privacy and determinism rules:
 * - relying parties the actor is not authorized to see are never named;
 *   they contribute only to per-kind aggregate counts;
 * - dependents are sorted by kind, then id, and bounded, with an
 *   explicit truncation flag;
 * - expired or already-revoked dependents have no effect and are not
 *   counted as affected;
 * - an open dispute blocks proceeding (`open-dispute`) until reviewed;
 * - a version mismatch is a concurrency conflict (`version-conflict`),
 *   so replaying a preview against a changed proof cannot proceed;
 * - only the proof owner, its issuer, or an admin may proceed; everyone
 *   else gets an aggregate-only preview (`unauthorized`).
 */

export type RevocationDependentKind =
  | "disclosure"
  | "offline-bundle"
  | "webhook"
  | "checkpoint"
  | "dispute"
  | "integration";

export type RevocationDependentStatus =
  | "active"
  | "pending"
  | "expired"
  | "already-revoked";

export type RevocationEffect =
  | "will-invalidate"
  | "will-notify"
  | "will-mark-revoked"
  | "requires-review"
  | "no-effect";

export type RevocationDependent = {
  id: string;
  kind: RevocationDependentKind;
  label: string;
  status: RevocationDependentStatus;
  /** Relying party this dependent belongs to, when applicable. */
  relyingPartyId: string | null;
  /** Open disputes block the revocation until reviewed. */
  open?: boolean;
};

export type RevocationActor = {
  id: string;
  role: "owner" | "issuer" | "admin" | "viewer";
  /** Relying parties this actor may see named. */
  authorizedRelyingPartyIds: readonly string[];
};

export type RevocationImpactInput = {
  proofId: string;
  proofStatus: "valid" | "expired" | "already-revoked";
  /** Optimistic-concurrency version of the proof record. */
  version: number;
  expectedVersion: number;
  actor: RevocationActor;
  dependents: readonly RevocationDependent[];
};

export type VisibleDependent = {
  id: string;
  kind: RevocationDependentKind;
  label: string;
  effect: RevocationEffect;
};

export type RevocationImpactPreview = {
  proofId: string;
  canProceed: boolean;
  code:
    | "allowed"
    | "unauthorized"
    | "version-conflict"
    | "already-revoked"
    | "proof-expired"
    | "open-dispute";
  /** Always true: the preview never grants authority by itself. */
  requiresServerAuthorization: true;
  visibleDependents: VisibleDependent[];
  /** Per-kind counts of affected dependents the actor may not see named. */
  redactedCounts: Record<RevocationDependentKind, number>;
  affectedCounts: Record<RevocationDependentKind, number>;
  totalAffected: number;
  truncated: boolean;
};

export const REVOCATION_PREVIEW_LIMIT = 100;

const KIND_ORDER: RevocationDependentKind[] = [
  "disclosure",
  "offline-bundle",
  "webhook",
  "checkpoint",
  "dispute",
  "integration",
];

function emptyCounts(): Record<RevocationDependentKind, number> {
  return {
    disclosure: 0,
    "offline-bundle": 0,
    webhook: 0,
    checkpoint: 0,
    dispute: 0,
    integration: 0,
  };
}

export function revocationEffectFor(
  dependent: Pick<RevocationDependent, "kind" | "status" | "open">,
): RevocationEffect {
  if (dependent.status === "expired" || dependent.status === "already-revoked") {
    return "no-effect";
  }
  switch (dependent.kind) {
    case "disclosure":
    case "offline-bundle":
    case "integration":
      return "will-invalidate";
    case "webhook":
      return "will-notify";
    case "checkpoint":
      // Anchored checkpoints are immutable; they stay, marked revoked.
      return "will-mark-revoked";
    case "dispute":
      return dependent.open ? "requires-review" : "will-notify";
  }
}

export function buildRevocationImpactPreview(
  input: RevocationImpactInput,
): RevocationImpactPreview {
  const authorizedParties = new Set(input.actor.authorizedRelyingPartyIds);
  const canSeeNamed = (dependent: RevocationDependent): boolean =>
    dependent.relyingPartyId === null ||
    authorizedParties.has(dependent.relyingPartyId);

  const sorted = [...input.dependents].sort((a, b) => {
    const byKind = KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind);
    return byKind !== 0 ? byKind : a.id.localeCompare(b.id);
  });
  const bounded = sorted.slice(0, REVOCATION_PREVIEW_LIMIT);

  const visibleDependents: VisibleDependent[] = [];
  const redactedCounts = emptyCounts();
  const affectedCounts = emptyCounts();
  let hasOpenDispute = false;

  for (const dependent of bounded) {
    const effect = revocationEffectFor(dependent);
    if (dependent.kind === "dispute" && dependent.open && effect !== "no-effect") {
      hasOpenDispute = true;
    }
    if (effect === "no-effect") continue;
    affectedCounts[dependent.kind] += 1;
    if (canSeeNamed(dependent)) {
      visibleDependents.push({
        id: dependent.id,
        kind: dependent.kind,
        label: dependent.label,
        effect,
      });
    } else {
      redactedCounts[dependent.kind] += 1;
    }
  }

  const totalAffected = KIND_ORDER.reduce(
    (sum, kind) => sum + affectedCounts[kind],
    0,
  );

  let code: RevocationImpactPreview["code"] = "allowed";
  if (input.actor.role === "viewer") code = "unauthorized";
  else if (input.expectedVersion !== input.version) code = "version-conflict";
  else if (input.proofStatus === "already-revoked") code = "already-revoked";
  else if (input.proofStatus === "expired") code = "proof-expired";
  else if (hasOpenDispute) code = "open-dispute";

  // An unauthorized actor sees aggregates only, never named dependents.
  const visible = code === "unauthorized" ? [] : visibleDependents;
  if (code === "unauthorized") {
    for (const dependent of visibleDependents) {
      redactedCounts[dependent.kind] += 1;
    }
  }

  return {
    proofId: input.proofId,
    canProceed: code === "allowed",
    code,
    requiresServerAuthorization: true,
    visibleDependents: visible,
    redactedCounts,
    affectedCounts,
    totalAffected,
    truncated: sorted.length > bounded.length,
  };
}

export function revocationDependentKindLabel(
  kind: RevocationDependentKind,
): string {
  switch (kind) {
    case "disclosure":
      return "Disclosures";
    case "offline-bundle":
      return "Offline bundles";
    case "webhook":
      return "Webhooks";
    case "checkpoint":
      return "Checkpoints";
    case "dispute":
      return "Disputes";
    case "integration":
      return "Integrations";
  }
}

export function revocationEffectLabel(effect: RevocationEffect): string {
  switch (effect) {
    case "will-invalidate":
      return "Will be invalidated";
    case "will-notify":
      return "Will be notified";
    case "will-mark-revoked":
      return "Will remain anchored, marked revoked";
    case "requires-review":
      return "Requires review before revocation";
    default:
      return "No effect";
  }
}
