/**
 * Issuer onboarding readiness checklist (#426).
 *
 * Evaluates evidence-backed prerequisites for issuer onboarding across
 * identity, key, schema, policy, contract, funding, and operational checks.
 *
 * Server evidence is authoritative: client-side completion flags can never
 * turn a failed, missing, or stale server check into a ready state. Stale
 * evidence remains visibly stale and blocks readiness.
 */

export const READINESS_CATEGORIES = [
  "identity",
  "key",
  "schema",
  "policy",
  "contract",
  "funding",
  "operational",
] as const;

export type ReadinessCategory = (typeof READINESS_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<ReadinessCategory, string> = {
  identity: "Organization identity",
  key: "Signing key",
  schema: "Credential schema",
  policy: "Disclosure policy",
  contract: "Contract configuration",
  funding: "Account funding",
  operational: "Operational readiness",
};

export type ServerEvidenceStatus = "pass" | "fail" | "missing" | "stale";

export type ReadinessEvidenceItem = {
  category: ReadinessCategory;
  /** Authoritative server check result. */
  serverStatus: ServerEvidenceStatus;
  /** ISO timestamp of when the server produced this evidence. */
  checkedAt: string | null;
  /** Stable evidence reference (e.g. audit or probe id). Never a secret. */
  evidenceRef?: string | null;
  /** Short human-readable explanation supplied by the server. */
  detail?: string | null;
  /** Client-only checkbox state persisted by the browser. Never authoritative. */
  clientCompleted?: boolean;
};

export type IssuerReadinessInput = {
  issuerId: string;
  items: ReadinessEvidenceItem[];
};

/** Evidence older than this is stale even when the server last reported pass. */
export const MAX_EVIDENCE_AGE_MS = 24 * 60 * 60 * 1000;

/** Roles allowed to mark an issuer's onboarding checklist complete. */
export const READINESS_APPROVER_ROLES = ["ADMIN", "ISSUER_MANAGER"] as const;

export type ReadinessItemState = "ready" | "blocking" | "stale";

export type EvaluatedReadinessItem = {
  category: ReadinessCategory;
  label: string;
  serverStatus: ServerEvidenceStatus;
  state: ReadinessItemState;
  blocking: boolean;
  stale: boolean;
  /** Client completion is echoed for transparency only; it never affects state. */
  clientCompleted: boolean;
  evidenceRef: string | null;
  detail: string | null;
  ageMs: number | null;
  reason: string;
};

export type IssuerReadinessResult = {
  issuerId: string;
  ready: boolean;
  items: EvaluatedReadinessItem[];
  blockingCount: number;
  staleCount: number;
  missingCount: number;
  failedCount: number;
  passedCount: number;
  /** Server-authoritative next action, or null when ready. */
  nextAction: string | null;
  /** True only when every server check passed fresh and the actor may approve. */
  canMarkReady: boolean;
  authorizedToApprove: boolean;
};

function evaluateAge(checkedAt: string | null, now: Date): number | null {
  if (!checkedAt) return null;
  const parsed = Date.parse(checkedAt);
  if (!Number.isFinite(parsed)) return null;
  return now.getTime() - parsed;
}

function reasonFor(
  serverStatus: ServerEvidenceStatus,
  ageMs: number | null,
  staleByAge: boolean,
  invalidTimestamp: boolean,
): string {
  if (serverStatus === "missing") return "Required evidence has not been recorded by the server.";
  if (serverStatus === "fail") return "The server reported this prerequisite as failed.";
  if (serverStatus === "stale") return "The server marked the recorded evidence as stale.";
  if (invalidTimestamp) return "The evidence timestamp is missing or invalid and cannot be trusted.";
  if (staleByAge) return "The server evidence is older than the freshness window and must be re-checked.";
  return "Server evidence passed and is fresh.";
}

/**
 * Evaluate issuer onboarding readiness at `now`. Evidence exactly
 * MAX_EVIDENCE_AGE_MS old is still fresh; one millisecond older is stale.
 * Client completion flags are ignored for readiness decisions.
 */
export function evaluateIssuerReadiness(
  input: IssuerReadinessInput,
  now: Date,
  actorRole?: string | null,
): IssuerReadinessResult {
  const byCategory = new Map<ReadinessCategory, ReadinessEvidenceItem>();
  for (const item of input.items) {
    if (!byCategory.has(item.category)) byCategory.set(item.category, item);
  }

  const items: EvaluatedReadinessItem[] = READINESS_CATEGORIES.map((category) => {
    const evidence = byCategory.get(category);
    if (!evidence) {
      return {
        category,
        label: CATEGORY_LABELS[category],
        serverStatus: "missing",
        state: "blocking",
        blocking: true,
        stale: false,
        clientCompleted: false,
        evidenceRef: null,
        detail: null,
        ageMs: null,
        reason: reasonFor("missing", null, false, false),
      };
    }

    const ageMs = evaluateAge(evidence.checkedAt, now);
    const invalidTimestamp = evidence.checkedAt === null || ageMs === null || ageMs < 0;
    // A future timestamp is untrusted, so treat the evidence as stale.
    const staleByAge = ageMs !== null && ageMs > MAX_EVIDENCE_AGE_MS;
    const serverStale = evidence.serverStatus === "stale";
    const passedServer = evidence.serverStatus === "pass";
    const stale = serverStale || (passedServer && (staleByAge || invalidTimestamp));
    const blocking = !passedServer || stale;
    const state: ReadinessItemState = stale ? "stale" : blocking ? "blocking" : "ready";
    const reason = passedServer && invalidTimestamp
      ? ageMs !== null && ageMs < 0
        ? "The evidence timestamp is in the future and cannot be trusted."
        : reasonFor(evidence.serverStatus, ageMs, staleByAge, invalidTimestamp)
      : reasonFor(evidence.serverStatus, ageMs, staleByAge, invalidTimestamp);

    return {
      category,
      label: CATEGORY_LABELS[category],
      serverStatus: evidence.serverStatus,
      state,
      blocking,
      stale,
      clientCompleted: evidence.clientCompleted === true,
      evidenceRef: evidence.evidenceRef ?? null,
      detail: evidence.detail ?? null,
      ageMs,
      reason,
    };
  });

  const blockingItems = items.filter((item) => item.blocking);
  const authorizedToApprove = Boolean(
    actorRole && (READINESS_APPROVER_ROLES as readonly string[]).includes(actorRole),
  );
  const ready = blockingItems.length === 0;
  const firstBlocking = blockingItems[0];
  return {
    issuerId: input.issuerId,
    ready,
    items,
    blockingCount: blockingItems.length,
    staleCount: items.filter((item) => item.stale).length,
    missingCount: items.filter((item) => item.serverStatus === "missing").length,
    failedCount: items.filter((item) => item.serverStatus === "fail").length,
    passedCount: items.filter((item) => item.state === "ready").length,
    nextAction: firstBlocking ? `${firstBlocking.label}: ${firstBlocking.reason}` : null,
    canMarkReady: ready && authorizedToApprove,
    authorizedToApprove,
  };
}

function allCategoriesPresent(input: IssuerReadinessInput): ReadinessEvidenceItem[] {
  const byCategory = new Map<ReadinessCategory, ReadinessEvidenceItem>();
  for (const item of input.items) {
    if (!byCategory.has(item.category)) byCategory.set(item.category, item);
  }
  return READINESS_CATEGORIES.map(
    (category) =>
      byCategory.get(category) ?? {
        category,
        serverStatus: "missing",
        checkedAt: null,
        clientCompleted: false,
      },
  );
}

/**
 * Return a copy of the input with client-only completion flags updated.
 * Server status, timestamps, and detail are never modified.
 */
export function setClientCompletion(
  input: IssuerReadinessInput,
  category: ReadinessCategory,
  completed: boolean,
): IssuerReadinessInput {
  const items = allCategoriesPresent(input).map((item) =>
    item.category === category ? { ...item, clientCompleted: completed } : { ...item },
  );
  return { ...input, items };
}

/** Synthetic sample used by the settings page to preview the checklist. */
export function syntheticReadinessInput(
  issuerId: string,
  checkedAt: string,
): IssuerReadinessInput {
  return {
    issuerId,
    items: READINESS_CATEGORIES.map((category, index) => ({
      category,
      serverStatus: category === "funding" && index === 5 ? "fail" : "pass",
      checkedAt,
      evidenceRef: `evidence-${category}-1`,
      detail: category === "funding" ? "Funding account below minimum reserve." : "Verified by readiness probe.",
      clientCompleted: false,
    })),
  };
}
