/**
 * Contract successor migration readiness (#266).
 * ==============================================
 *
 * Users need clear route-level guidance when a contract is preparing to
 * move, has been decommissioned, or has been replaced by a successor. This
 * module is the single source of truth for the *client-side* interpretation
 * of that state:
 *
 *   - it validates and normalizes a migration-status document,
 *   - it decides which capabilities (read vs write) remain available, and
 *   - it resolves the only links the UI is ever allowed to follow.
 *
 * IMPORTANT — this is a UX/readiness layer, not a security boundary. The
 * server remains the only thing that may allow or reject a request. Every
 * value here is attacker-controlled (it can be edited in devtools or the
 * module's fail-closed checks can be bypassed entirely), so the checks below
 * exist to keep the *UI honest*, never to grant or withhold real authority.
 *
 * Fail-closed contract:
 *   - An unsupported schema version, an unparseable shape, or a status that
 *     was computed for a different network never enables a write.
 *   - Read-only access is preserved through every migration phase, including
 *     "decommissioned" and "replaced".
 *   - A successor link is only ever offered when the successor is
 *     server-attested as verified, carries a well-formed contract ID, is not
 *     the same as the current contract, and points at a safe HTTPS URL. The
 *     client must never redirect to an unverified successor.
 *
 * There is no `/contracts/migration-status` route in
 * `lib/api/openapi/earnproof-api.v1.json` yet. `fetchContractMigrationStatus`
 * is the production client for this frontend's forward contract for that
 * route (see its own comment below); `fetchMockContractMigrationStatus`
 * remains a fixture for local development/tests only and is never wired as
 * the default in `ContractMigrationStatusBanner`.
 */

import { appConfig } from "@/config/app";
import { fetchWithTimeout } from "@/lib/api/client";
import { recordNetworkFailure, recordNetworkSuccess } from "@/lib/network";

export const CONTRACT_MIGRATION_SCHEMA_VERSION = 1;

export const MIGRATION_PHASES = [
  "stable",
  "preparing",
  "migrating",
  "decommissioned",
  "replaced",
] as const;

export type MigrationPhase = (typeof MIGRATION_PHASES)[number];

/** A Stellar contract ID in StrKey form ("C" + 55 base32 characters). */
export type ContractId = string;

export type SuccessorContract = {
  contractId: ContractId;
  /**
   * Server-attested flag: the backend has independently confirmed this is the
   * intended successor for `currentContractId`. A missing/false value must be
   * treated as unverified.
   */
  verified: boolean;
  label?: string;
  /** Optional deep link into the successor's own migration guide. */
  migrationGuideUrl?: string;
};

export type ContractMigrationStatus = {
  schemaVersion: number;
  network: string;
  currentContractId: ContractId;
  phase: MigrationPhase;
  /** When the phase took effect (ISO-8601), if known. */
  effectiveAt?: string;
  /** When writes were first disabled (ISO-8601), if known. */
  readOnlySince?: string;
  /** Public status/announcement page. Safe to show regardless of successor trust. */
  statusPageUrl?: string;
  successor?: SuccessorContract;
  /**
   * Decommission grace period: when the grace period for decommissioned contracts
   * ends (ISO-8601). After this, the contract is fully terminal and cannot be
   * recovered. During the grace period, limited read-only access and data export
   * operations remain available.
   */
  gracePeriodEndsAt?: string;
  /**
   * Optional hint about the grace period duration in milliseconds. Useful for
   * estimating remaining time if gracePeriodEndsAt is unavailable.
   */
  gracePeriodDurationMs?: number;
};

export type MigrationCapability = "read" | "write";

export function isMigrationPhase(value: unknown): value is MigrationPhase {
  return (
    typeof value === "string" &&
    (MIGRATION_PHASES as readonly string[]).includes(value)
  );
}

/**
 * Validates that a status document is one this client understands. Anything
 * else (wrong schema version, missing phase, non-string IDs) is "unsupported"
 * and callers must fall back to the fail-closed behavior.
 */
export function isSupportedMigrationStatus(
  status: ContractMigrationStatus | null | undefined,
): status is ContractMigrationStatus {
  if (!status || typeof status !== "object") {
    return false;
  }
  if (status.schemaVersion !== CONTRACT_MIGRATION_SCHEMA_VERSION) {
    return false;
  }
  if (!isMigrationPhase(status.phase)) {
    return false;
  }
  if (typeof status.currentContractId !== "string") {
    return false;
  }
  if (typeof status.network !== "string") {
    return false;
  }
  return true;
}

/**
 * A status computed for a different network can never be trusted to gate this
 * deployment's actions, so it is treated exactly like an unsupported document.
 */
export function isMigrationStatusForCurrentNetwork(
  status: ContractMigrationStatus | null | undefined,
): status is ContractMigrationStatus {
  return isSupportedMigrationStatus(status) && status.network === appConfig.stellarNetwork;
}

const STELLAR_CONTRACT_ID_PATTERN = /^C[A-Z2-7]{55}$/;

/** True for a well-formed Stellar contract ID (StrKey "C..." form). */
export function isValidContractId(value: unknown): value is ContractId {
  return typeof value === "string" && STELLAR_CONTRACT_ID_PATTERN.test(value);
}

/**
 * Only absolute HTTPS links with no embedded credentials are safe to surface.
 * Rejecting everything else prevents `javascript:`, `data:`, and userinfo
 * smuggling through a status document.
 */
export function isSafeSuccessorUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") {
    return false;
  }
  if (parsed.username || parsed.password) {
    return false;
  }
  return true;
}

/**
 * A successor is trusted only when it is explicitly server-attested, carries a
 * valid contract ID, and differs from the contract currently in use. Every
 * other combination is treated as unverified.
 */
export function isSuccessorTrusted(
  status: ContractMigrationStatus | null | undefined,
): boolean {
  if (!isSupportedMigrationStatus(status)) {
    return false;
  }
  const successor = status.successor;
  if (!successor) {
    return false;
  }
  if (successor.verified !== true) {
    return false;
  }
  if (!isValidContractId(successor.contractId)) {
    return false;
  }
  if (successor.contractId === status.currentContractId) {
    return false;
  }
  return true;
}

/**
 * The successor migration-guide link, or `null`. This is the ONLY function
 * that may ever produce a link to a successor, and it returns `null` for any
 * unverified successor — so the UI has no way to redirect to one by accident.
 */
export function resolveSuccessorGuideLink(
  status: ContractMigrationStatus | null | undefined,
): { href: string; label: string } | null {
  if (!isSuccessorTrusted(status)) {
    return null;
  }
  const url = status!.successor!.migrationGuideUrl;
  if (!isSafeSuccessorUrl(url)) {
    return null;
  }
  return { href: url, label: "Migration guide" };
}

/**
 * The public status-page link, or `null`. Unlike the successor link this does
 * not depend on successor trust (it is an announcement, not a redirect target).
 */
export function resolveStatusPageLink(
  status: ContractMigrationStatus | null | undefined,
): { href: string; label: string } | null {
  if (!isSupportedMigrationStatus(status)) {
    return null;
  }
  if (!isSafeSuccessorUrl(status.statusPageUrl)) {
    return null;
  }
  return { href: status.statusPageUrl, label: "Migration status" };
}

/** Phases in which the deployment is read-only. */
export function isReadOnlyPhase(phase: MigrationPhase): boolean {
  return phase === "migrating" || phase === "decommissioned" || phase === "replaced";
}

/**
 * Whether a capability is still available under `status`.
 *
 * - `null`/absent status means "no migration information" → nothing is gated.
 * - Reads are preserved through every phase (including decommissioned).
 * - Writes are allowed only while merely "preparing" (users can still finish
 *   work and export it) and are disabled from "migrating" onward.
 * - Unsupported or wrong-network documents fail closed for writes.
 */
export function canPerform(
  status: ContractMigrationStatus | null | undefined,
  capability: MigrationCapability,
): boolean {
  if (!status) {
    return true;
  }
  if (!isMigrationStatusForCurrentNetwork(status)) {
    // Unknown shape/version/network: never unlock a write, keep reads.
    return capability === "read";
  }
  if (status.phase === "stable") {
    return true;
  }
  if (capability === "read") {
    return true;
  }
  return status.phase === "preparing";
}

/**
 * A short, user-facing reason explaining why writes are unavailable, or `null`
 * when writes are allowed (or only reads are being gated).
 */
export function migrationGateReason(
  status: ContractMigrationStatus | null | undefined,
): string | null {
  if (!status || canPerform(status, "write")) {
    return null;
  }
  return "This contract is migrating. Changes are temporarily disabled; read-only access remains available.";
}

export type MigrationBannerTone = "warning" | "danger";

export type MigrationBannerCopy = {
  tone: MigrationBannerTone;
  title: string;
  detail: string;
  readOnly: boolean;
  /** Optional countdown text for grace periods. */
  countdown?: string;
  /** Optional summary of permitted actions. */
  actionSummary?: string;
};

/**
 * The banner copy for a status, or `null` when there is nothing to announce
 * (stable phase, absent status, or an unsupported/wrong-network document,
 * which is surfaced elsewhere rather than as a migration announcement).
 */
export function migrationBannerCopy(
  status: ContractMigrationStatus | null | undefined,
): MigrationBannerCopy | null {
  if (!isSupportedMigrationStatus(status)) {
    return null;
  }
  if (!isMigrationStatusForCurrentNetwork(status)) {
    return null;
  }
  const readOnly = isReadOnlyPhase(status.phase);

  switch (status.phase) {
    case "stable":
      return null;
    case "preparing":
      return {
        tone: "warning",
        title: "This contract is preparing to migrate.",
        detail:
          "Writes are still available for now, but finish and export any in-progress work before the migration window.",
        readOnly,
      };
    case "migrating":
      return {
        tone: "warning",
        title: "This contract is migrating.",
        detail:
          "Writes are paused while state is transferred. Read-only access remains available and your data is unchanged.",
        readOnly,
      };
    case "decommissioned": {
      const isTerminalNow = isTerminal(status);
      const countdown = getDecommissionCountdown(status);
      const inGrace = isInGracePeriod(status);

      if (isTerminalNow) {
        return {
          tone: "danger",
          title: "This contract has been fully decommissioned.",
          detail: "The grace period has expired. This contract is no longer accessible.",
          readOnly: true,
        };
      }

      if (inGrace && countdown) {
        return {
          tone: "danger",
          title: "This contract is decommissioned and in grace period.",
          detail:
            "Writes are disabled. Export your data and migrate to the successor contract before the grace period expires.",
          readOnly: true,
          countdown,
          actionSummary: "Export data and prepare for migration.",
        };
      }

      return {
        tone: "danger",
        title: "This contract has been decommissioned.",
        detail:
          "Writes are disabled and no longer accepted. Read-only access remains available for existing data.",
        readOnly,
      };
    }
    case "replaced":
      return {
        tone: "danger",
        title: "This contract has been replaced.",
        detail:
          "This deployment is read-only. Continue on the verified successor contract if one is listed below.",
        readOnly,
      };
  }
}

/**
 * How long a successfully-fetched status may be trusted to authorize a
 * successor redirect before it must be re-validated by another fetch. This
 * is deliberately shorter than how long the banner keeps *showing* a status
 * (an unreachable backend must never silently re-enable writes — see
 * `ContractMigrationStatusBanner` — but it also must never let an
 * increasingly-stale cached "replaced" status keep pointing users at a
 * successor without checking back in).
 */
export const MIGRATION_STATUS_MAX_AGE_MS = 10 * 60 * 1000; // 10 minutes

/**
 * Whether a status fetched at `fetchedAt` is still fresh enough to authorize
 * a successor redirect. A status that has merely gone stale is NOT treated
 * as "no migration information" (which would wrongly re-enable writes) — it
 * is still rendered and still gates writes; it simply stops being eligible
 * to produce a new successor link until revalidated.
 */
export function isMigrationStatusFresh(fetchedAt: number | null, now: number = Date.now()): boolean {
  if (fetchedAt === null) {
    return false;
  }
  const age = now - fetchedAt;
  if (age < 0) {
    // Clock skew/tamper guard, same convention as the capability cache.
    return false;
  }
  return age < MIGRATION_STATUS_MAX_AGE_MS;
}

/**
 * Decommission grace period utilities (#391).
 * =============================================
 *
 * When a contract is decommissioned, operators have a grace period to:
 * - Export existing data
 * - Migrate to the successor contract
 * - Complete read-only operations
 *
 * After the grace period expires, the contract enters a terminal state.
 */

/**
 * Parses an ISO-8601 timestamp, with tamper protection: dates in the future
 * (beyond a reasonable clock-skew tolerance) are treated as invalid to prevent
 * UI state from being manipulated. Timestamps exactly at or slightly in the
 * past are accepted; this allows for clock skew and latency.
 */
export function parseIso8601Date(value: string | undefined, now: number = Date.now()): number | null {
  if (!value || typeof value !== "string") {
    return null;
  }
  let parsed: number;
  try {
    parsed = new Date(value).getTime();
  } catch {
    return null;
  }
  if (!Number.isFinite(parsed)) {
    return null;
  }
  // Reject timestamps more than 5 minutes in the future (clock skew guard).
  const clockSkewTolerance = 5 * 60 * 1000;
  if (parsed > now + clockSkewTolerance) {
    return null;
  }
  return parsed;
}

/**
 * Remaining grace period in milliseconds, or null if:
 * - No grace period is configured
 * - The grace period has expired
 * - The timestamps cannot be parsed (clock skew/tampering)
 */
export function getRemainingGracePeriodMs(
  status: ContractMigrationStatus | null | undefined,
  now: number = Date.now(),
): number | null {
  if (!isSupportedMigrationStatus(status)) {
    return null;
  }
  if (status.phase !== "decommissioned") {
    return null;
  }
  const endsAt = parseIso8601Date(status.gracePeriodEndsAt, now);
  if (endsAt === null) {
    return null;
  }
  const remaining = endsAt - now;
  if (remaining <= 0) {
    return null; // Grace period has expired.
  }
  return remaining;
}

/**
 * True when the contract is in an active decommission grace period where
 * limited operations (data export, read-only access) remain available before
 * the contract becomes fully terminal.
 */
export function isInGracePeriod(
  status: ContractMigrationStatus | null | undefined,
  now: number = Date.now(),
): boolean {
  return getRemainingGracePeriodMs(status, now) !== null;
}

/**
 * True when the contract has exited its grace period and entered a terminal
 * state (no recovery possible, all operations including reads may be blocked).
 */
export function isTerminal(
  status: ContractMigrationStatus | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!isSupportedMigrationStatus(status)) {
    return false;
  }
  if (status.phase !== "decommissioned") {
    return false;
  }
  // Terminal if a grace period was specified but has expired.
  if (status.gracePeriodEndsAt !== undefined) {
    return getRemainingGracePeriodMs(status, now) === null;
  }
  // If no grace period was specified, treat as terminal after a default
  // threshold (e.g., 30 days from effectiveAt).
  if (status.effectiveAt) {
    const effectiveAt = parseIso8601Date(status.effectiveAt, now);
    if (effectiveAt !== null) {
      const DEFAULT_GRACE_PERIOD_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
      return now - effectiveAt > DEFAULT_GRACE_PERIOD_MS;
    }
  }
  return false;
}

/**
 * Human-readable countdown string (e.g., "2 days, 3 hours remaining").
 * Returns null if no active grace period or if countdown cannot be computed.
 *
 * Countdown precision degrades at larger timescales: days are shown down to
 * single-digit precision, hours are shown with single-digit precision below
 * 1 day, and minutes are shown below 1 hour.
 */
export function getDecommissionCountdown(
  status: ContractMigrationStatus | null | undefined,
  now: number = Date.now(),
): string | null {
  const remainingMs = getRemainingGracePeriodMs(status, now);
  if (remainingMs === null) {
    return null;
  }

  const seconds = Math.floor(remainingMs / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) {
    const remainingHours = hours % 24;
    if (days === 1) {
      return remainingHours === 0
        ? "1 day remaining"
        : `1 day, ${remainingHours} hour${remainingHours === 1 ? "" : "s"} remaining`;
    }
    return remainingHours === 0
      ? `${days} days remaining`
      : `${days} days, ${remainingHours} hour${remainingHours === 1 ? "" : "s"} remaining`;
  }

  if (hours > 0) {
    const remainingMinutes = minutes % 60;
    return remainingMinutes === 0
      ? `${hours} hour${hours === 1 ? "" : "s"} remaining`
      : `${hours} hour${hours === 1 ? "" : "s"}, ${remainingMinutes} minute${remainingMinutes === 1 ? "" : "s"} remaining`;
  }

  if (minutes > 0) {
    return `${minutes} minute${minutes === 1 ? "" : "s"} remaining`;
  }

  return "Less than 1 minute remaining";
}

/**
 * Permitted actions summary during a decommission grace period.
 * Describes which capabilities are available and what actions should be prioritized.
 */
export type PermittedActions = {
  /** Whether data export / read operations are still available. */
  canExport: boolean;
  /** Whether basic reads are available. */
  canRead: boolean;
  /** Whether any writes are permitted (normally false during decommission). */
  canWrite: boolean;
  /** User-facing summary of what to do before grace period expires. */
  actionSummary: string;
};

/**
 * Summary of which actions remain permitted given the current migration state.
 * Always returns a result even for unsupported/null statuses (permissive by default).
 */
export function getPermittedActions(
  status: ContractMigrationStatus | null | undefined,
): PermittedActions {
  if (!isSupportedMigrationStatus(status)) {
    // Unsupported/null: assume nothing is restricted.
    return {
      canExport: true,
      canRead: true,
      canWrite: true,
      actionSummary: "No migration in progress.",
    };
  }

  const canRead = canPerform(status, "read");
  const canWrite = canPerform(status, "write");

  switch (status.phase) {
    case "stable":
      return {
        canExport: true,
        canRead: true,
        canWrite: true,
        actionSummary: "All operations are available.",
      };

    case "preparing":
      return {
        canExport: true,
        canRead: true,
        canWrite: true,
        actionSummary:
          "All operations remain available. Migration will begin soon — finish and export any in-progress work.",
      };

    case "migrating":
      return {
        canExport: false,
        canRead: true,
        canWrite: false,
        actionSummary:
          "Read-only access is available. Writes are paused during state transfer. Check the status page for updates.",
      };

    case "decommissioned": {
      const inGrace = isInGracePeriod(status);
      const isTerminalNow = isTerminal(status);

      if (isTerminalNow) {
        return {
          canExport: false,
          canRead: false,
          canWrite: false,
          actionSummary: "Grace period has expired. This contract is fully decommissioned and no longer accessible.",
        };
      }

      if (inGrace) {
        return {
          canExport: true,
          canRead: true,
          canWrite: false,
          actionSummary:
            "Export your data and migrate to the successor contract before the grace period expires.",
        };
      }

      // Decommissioned but no grace period configured.
      return {
        canExport: true,
        canRead: true,
        canWrite: false,
        actionSummary: "Export your data and migrate to the successor contract as soon as possible.",
      };
    }

    case "replaced":
      return {
        canExport: false,
        canRead: true,
        canWrite: false,
        actionSummary: "This contract has been replaced. Migrate to the verified successor contract.",
      };
  }
}

/**
 * Successor readiness check: indicates whether a successor is available,
 * verified, and ready to accept migration.
 */
export type SuccessorReadiness = {
  /** A successor contract is listed in the status. */
  isAvailable: boolean;
  /** The successor has been verified by the backend. */
  isVerified: boolean;
  /** The successor details are valid and can be migrated to. */
  isReady: boolean;
  /** User-facing status message. */
  statusMessage: string;
};

/**
 * Check whether the successor contract is ready to receive migration traffic.
 */
export function getSuccessorReadiness(
  status: ContractMigrationStatus | null | undefined,
): SuccessorReadiness {
  if (!isSupportedMigrationStatus(status)) {
    return {
      isAvailable: false,
      isVerified: false,
      isReady: false,
      statusMessage: "No successor information available.",
    };
  }

  const successor = status.successor;

  if (!successor) {
    return {
      isAvailable: false,
      isVerified: false,
      isReady: false,
      statusMessage: "No successor contract specified.",
    };
  }

  const isVerified = successor.verified === true;
  const hasValidId = isValidContractId(successor.contractId);
  const isDifferent = successor.contractId !== status.currentContractId;
  const hasGuide = resolveSuccessorGuideLink(status) !== null;

  if (!isVerified) {
    return {
      isAvailable: true,
      isVerified: false,
      isReady: false,
      statusMessage: "Successor contract is not verified by the backend.",
    };
  }

  if (!hasValidId || !isDifferent) {
    return {
      isAvailable: true,
      isVerified: true,
      isReady: false,
      statusMessage: "Successor contract details are invalid.",
    };
  }

  return {
    isAvailable: true,
    isVerified: true,
    isReady: true,
    statusMessage: hasGuide
      ? "Verified successor contract is ready. Follow the migration guide to continue."
      : "Verified successor contract is ready.",
  };
}

/**
 * Real migration-status client (#308).
 * =====================================
 * `GET {apiUrl}/contracts/migration-status` — not yet in
 * `earnproof-api.v1.json`; this is this frontend's forward contract for it.
 * Unauthenticated: the banner this feeds is mounted in the root layout,
 * before any session exists, so the endpoint must be reachable without a
 * bearer token.
 */
export const CONTRACT_MIGRATION_STATUS_PATH = "/contracts/migration-status" as const;

export type MigrationStatusFetchReason = "network" | "malformed" | "unauthorized" | "untrusted";

/** Thrown by `fetchContractMigrationStatus` for any outcome other than a trusted 200/304. */
export class MigrationStatusError extends Error {
  readonly reason: MigrationStatusFetchReason;

  constructor(reason: MigrationStatusFetchReason, message: string) {
    super(message);
    this.name = "MigrationStatusError";
    this.reason = reason;
  }
}

/**
 * Runtime shape guard, stricter than `isSupportedMigrationStatus`: it checks
 * every field's type, not just the ones gating decisions, so a response the
 * server shaped incorrectly can never be partially trusted.
 */
export function isWellFormedMigrationStatus(value: unknown): value is ContractMigrationStatus {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as Partial<ContractMigrationStatus>;
  if (typeof candidate.schemaVersion !== "number") return false;
  if (typeof candidate.network !== "string") return false;
  if (typeof candidate.currentContractId !== "string") return false;
  if (!isMigrationPhase(candidate.phase)) return false;
  if (candidate.effectiveAt !== undefined && typeof candidate.effectiveAt !== "string") return false;
  if (candidate.readOnlySince !== undefined && typeof candidate.readOnlySince !== "string") return false;
  if (candidate.statusPageUrl !== undefined && typeof candidate.statusPageUrl !== "string") return false;
  if (candidate.gracePeriodEndsAt !== undefined && typeof candidate.gracePeriodEndsAt !== "string") return false;
  if (candidate.gracePeriodDurationMs !== undefined && typeof candidate.gracePeriodDurationMs !== "number") return false;
  if (candidate.successor !== undefined) {
    if (!candidate.successor || typeof candidate.successor !== "object") return false;
    const successor = candidate.successor as Partial<SuccessorContract>;
    if (typeof successor.contractId !== "string") return false;
    if (typeof successor.verified !== "boolean") return false;
    if (successor.label !== undefined && typeof successor.label !== "string") return false;
    if (successor.migrationGuideUrl !== undefined && typeof successor.migrationGuideUrl !== "string") {
      return false;
    }
  }
  return true;
}

export type MigrationStatusFetchResult =
  | { kind: "fresh"; status: ContractMigrationStatus; etag: string | null }
  | { kind: "not-modified" };

/**
 * Fetches the migration status directly from the backend. Bounded by the
 * same request timeout as every other client in this codebase, cancellable
 * via `AbortSignal`, and supports conditional revalidation via `etag`
 * (mirrors `fetchCapabilityDocument` in `lib/api/capabilities.ts`).
 *
 * Fails closed (throws `MigrationStatusError`) for any network failure, a
 * non-2xx/304 response, a malformed body, or a well-formed body computed for
 * a different network than this deployment's (`"untrusted"`) — the same
 * fail-closed reasons `fetchCapabilityDocument` uses, for consistency.
 */
export async function fetchContractMigrationStatus(
  options: { signal?: AbortSignal; etag?: string | null } = {},
): Promise<MigrationStatusFetchResult> {
  const { signal, etag } = options;

  let response: Response;
  try {
    response = await fetchWithTimeout(`${appConfig.apiUrl}${CONTRACT_MIGRATION_STATUS_PATH}`, {
      method: "GET",
      signal,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(etag ? { "If-None-Match": etag } : {}),
      },
    });
  } catch (error) {
    recordNetworkFailure();
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new MigrationStatusError("network", "Could not reach the migration status endpoint.");
  }

  if (response.status === 304) {
    recordNetworkSuccess();
    return { kind: "not-modified" };
  }

  if (!response.ok) {
    recordNetworkFailure();
    if (response.status === 401 || response.status === 403) {
      throw new MigrationStatusError("unauthorized", "The migration status endpoint rejected this request.");
    }
    throw new MigrationStatusError("network", `The migration status endpoint returned ${response.status}.`);
  }

  recordNetworkSuccess();

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new MigrationStatusError("malformed", "The migration status response was not valid JSON.");
  }

  if (!isWellFormedMigrationStatus(body)) {
    throw new MigrationStatusError("malformed", "The migration status response was malformed.");
  }

  if (!isMigrationStatusForCurrentNetwork(body)) {
    throw new MigrationStatusError(
      "untrusted",
      "The migration status was not computed for this deployment's network.",
    );
  }

  return { kind: "fresh", status: body, etag: response.headers.get("etag") };
}

/**
 * Fixture/forward-contract provider for the (not-yet-existing) migration
 * endpoint. Returns a "stable" status by default so the banner stays silent in
 * configurations where no migration is in progress. Tests and local
 * development pass `overrides` to simulate preparing/migrating/replaced states.
 *
 * Never wired as the production default — see `fetchContractMigrationStatus`
 * above and `ContractMigrationStatusBanner`'s default fetcher.
 */
export async function fetchMockContractMigrationStatus(
  overrides: Partial<ContractMigrationStatus> = {},
): Promise<ContractMigrationStatus> {
  return {
    schemaVersion: CONTRACT_MIGRATION_SCHEMA_VERSION,
    network: appConfig.stellarNetwork,
    currentContractId: "",
    phase: "stable",
    ...overrides,
  };
}
