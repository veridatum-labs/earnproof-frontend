/**
 * Security incident response workspace (#421).
 *
 * Read and update model for the incident operations view at
 * `/settings/security`. Contract: `lib/api/openapi/earnproof-api.v1.json`
 * (`GET /security-incidents`, `POST /security-incidents/{incidentId}/transitions`).
 * Operator guide: `docs/security-incident-response.md`.
 *
 * The server remains the authority. An action is available only when it is in
 * the incident's server-issued `authorizedActions` list and every local check
 * passes. Restricted evidence is redacted in the client for non-ADMIN roles
 * even if the server sends its reference; evidence carrying fields outside the
 * contract is withheld whole and never stored.
 */

import { ApiConflictError, apiClient, bearer, retryMutation, retryRead } from "@/lib/api/client";
import { isValidOpaqueCursor, MAX_CURSOR_LENGTH } from "@/lib/api/opaque-cursor";
import { ApiError } from "@/lib/errors";
import { generateCorrelationId } from "@/lib/telemetry/correlation";

export const INCIDENT_SEVERITIES = ["SEV1", "SEV2", "SEV3", "SEV4"] as const;
export type IncidentSeverity = (typeof INCIDENT_SEVERITIES)[number];

export const INCIDENT_STATUSES = [
  "open",
  "investigating",
  "contained",
  "monitoring",
  "resolved",
  "closed",
] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

export const INCIDENT_ACTIONS = ["acknowledge", "contain", "monitor", "resolve", "close"] as const;
export type IncidentAction = (typeof INCIDENT_ACTIONS)[number];

export const INCIDENT_VIEWER_ROLES = ["ADMIN", "ISSUER"] as const;
export const INCIDENT_EVIDENCE_KINDS = [
  "log",
  "screenshot",
  "transaction",
  "identity",
  "key",
  "network",
  "other",
] as const;
export type IncidentEvidenceKind = (typeof INCIDENT_EVIDENCE_KINDS)[number];

export const INCIDENT_EVIDENCE_SENSITIVITIES = ["public", "internal", "restricted"] as const;
export type IncidentEvidenceSensitivity = (typeof INCIDENT_EVIDENCE_SENSITIVITIES)[number];

export const INCIDENT_TIMELINE_KINDS = [
  "reported",
  "triaged",
  "containment",
  "evidence",
  "communication",
  "status",
  "closure",
] as const;
export type IncidentTimelineKind = (typeof INCIDENT_TIMELINE_KINDS)[number];

export const INCIDENT_CONTAINMENT_STATUSES = ["pending", "applied", "failed"] as const;
export type IncidentContainmentStatus = (typeof INCIDENT_CONTAINMENT_STATUSES)[number];

export const INCIDENT_COMMUNICATION_STATUSES = [
  "pending",
  "drafted",
  "published",
  "updated",
  "closed",
] as const;
export type IncidentCommunicationStatus = (typeof INCIDENT_COMMUNICATION_STATUSES)[number];

export const INCIDENT_CLOSURE_REVIEW_STATES = [
  "not-started",
  "in-review",
  "approved",
  "rejected",
] as const;
export type IncidentClosureReviewState = (typeof INCIDENT_CLOSURE_REVIEW_STATES)[number];

export type IncidentTimelineEvent = {
  id: string;
  at: string;
  actor: string;
  kind: IncidentTimelineKind;
  summary: string;
  referenceId: string | null;
};

export type IncidentContainmentAction = {
  id: string;
  label: string;
  status: IncidentContainmentStatus;
  updatedAt: string;
};

export type IncidentEvidence = {
  id: string;
  kind: IncidentEvidenceKind;
  sensitivity: IncidentEvidenceSensitivity;
  label: string;
  reference: string | null;
  redacted: boolean;
  collectedAt: string;
};

export type IncidentCommunication = {
  status: IncidentCommunicationStatus;
  updatedAt: string;
  reference: string | null;
};

export type IncidentClosureReview = {
  state: IncidentClosureReviewState;
  reviewerLabel: string | null;
  reviewedAt: string | null;
};

export type SecurityIncident = {
  id: string;
  title: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  /** Optimistic-concurrency version; transitions must echo the seen value. */
  version: number;
  ownerId: string;
  ownerLabel: string;
  teamLabel: string;
  openedAt: string;
  updatedAt: string;
  timeline: IncidentTimelineEvent[];
  containmentActions: IncidentContainmentAction[];
  evidence: IncidentEvidence[];
  communication: IncidentCommunication;
  closureReview: IncidentClosureReview;
  /** Actions the server currently authorizes for this caller. */
  authorizedActions: IncidentAction[];
  /** Client-side count of evidence items withheld by validation. */
  withheldEvidenceCount: number;
};

/** An incident older than this is stale. Exactly this age is still fresh. */
export const INCIDENT_STALE_AFTER_MS = 5 * 60 * 1000;
export const INCIDENT_PAGE_LIMIT_DEFAULT = 25;
export const INCIDENT_PAGE_LIMIT_MAX = 50;
export const INCIDENT_MAX_TIMELINE_EVENTS = 100;
export const INCIDENT_MAX_CONTAINMENT_ACTIONS = 25;
export const INCIDENT_MAX_EVIDENCE = 50;
export const INCIDENT_MAX_CURSOR_LENGTH = MAX_CURSOR_LENGTH;

export type IncidentActionDenialCode =
  | "invalid-incident"
  | "unauthorized"
  | "version-conflict"
  | "terminal"
  | "stale-refresh-required"
  | "server-not-authorized"
  | "invalid-state"
  | "closure-review-required";

export type IncidentActionDecision =
  | { allowed: true; code: "allowed" }
  | { allowed: false; code: IncidentActionDenialCode };

export const INCIDENT_ACTION_DENIAL_REASONS: Record<IncidentActionDenialCode, string> = {
  "invalid-incident": "This incident record is malformed. Refresh to reload it.",
  unauthorized: "Your role cannot perform this action.",
  "version-conflict": "This incident changed since it was loaded. Refresh first.",
  terminal: "This incident is closed and accepts no further actions.",
  "stale-refresh-required": "This incident view is stale. Refresh before acting.",
  "server-not-authorized": "The server has not authorized this transition for your session.",
  "invalid-state": "This action is not available in the current state.",
  "closure-review-required": "Closure review must be approved before closing.",
};

export type IncidentErrorKind =
  | "invalid-request"
  | "unauthorized"
  | "forbidden"
  | "conflict"
  | "rejected"
  | "unavailable"
  | "invalid-response"
  | "failed";

export class IncidentRequestError extends Error {
  readonly kind: IncidentErrorKind;
  readonly requestId: string;

  constructor(kind: IncidentErrorKind, requestId: string, message: string) {
    super(message);
    this.name = "IncidentRequestError";
    this.kind = kind;
    this.requestId = requestId;
  }
}

export type FetchedSecurityIncidentReport = {
  incidents: SecurityIncident[];
  nextCursor: string | null;
  requestId: string;
  invalidCount: number;
  withheldEvidenceCount: number;
};

export type FetchedIncidentTransition = {
  incident: SecurityIncident;
  transitionId: string;
  requestId: string;
};

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const REFERENCE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const ACTION_SOURCE_STATUS: Record<IncidentAction, IncidentStatus> = {
  acknowledge: "open",
  contain: "investigating",
  monitor: "contained",
  resolve: "monitoring",
  close: "resolved",
};
const ISSUER_ACTIONS: ReadonlySet<IncidentAction> = new Set(["acknowledge", "contain", "monitor"]);

/**
 * Keys that would carry raw evidence content. Presence withholds the whole
 * evidence item. Compared after lowercasing and removing `-`/`_`.
 */
const FORBIDDEN_EVIDENCE_KEYS = new Set(
  [
    "content",
    "raw",
    "payload",
    "body",
    "data",
    "secret",
    "token",
    "authorization",
    "cookie",
    "password",
    "privatekey",
    "seed",
    "mnemonic",
    "signedxdr",
    "xdr",
    "walletaddress",
    "ipaddress",
    "useragent",
    "email",
    "url",
    "uri",
    "href",
    "path",
    "file",
    "bytes",
    "blob",
    "sample",
    "note",
    "notes",
  ].map((key) => key.replace(/[-_]/g, "")),
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function oneOf<T extends string>(list: readonly T[], value: unknown): T | null {
  return list.find((entry) => entry === value) ?? null;
}

function safeId(value: unknown): string | null {
  return typeof value === "string" && ID_PATTERN.test(value) ? value : null;
}

function safeTimestamp(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 && !Number.isNaN(Date.parse(value))
    ? value
    : null;
}

function safeText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLength) return null;
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  if (/:\/\/|eyJ[A-Za-z0-9_-]{8,}|(?:bearer|token|secret|password|sk_|key_)\s*[=:.]/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function safeReference(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string" || !REFERENCE_PATTERN.test(value)) return null;
  if (/^eyJ/i.test(value)) return null;
  if (/^(sk|pk|key|tok|token|bearer|secret)[_.-]/i.test(value)) return null;
  return value;
}

export function canViewIncidentResponse(role: string | null | undefined): boolean {
  return INCIDENT_VIEWER_ROLES.some((allowed) => allowed === role);
}

export function canPerformIncidentAction(
  role: string | null | undefined,
  action: IncidentAction,
): boolean {
  if (role === "ADMIN") return true;
  if (role === "ISSUER") return ISSUER_ACTIONS.has(action);
  return false;
}

export function isIncidentStale(
  incident: Pick<SecurityIncident, "status" | "updatedAt">,
  now: Date,
): boolean {
  if (incident.status === "closed") return false;
  const updated = Date.parse(incident.updatedAt);
  if (Number.isNaN(updated)) return true;
  return now.getTime() - updated > INCIDENT_STALE_AFTER_MS;
}

export function isWellFormedIncident(incident: SecurityIncident): boolean {
  return (
    isRecord(incident) &&
    typeof incident.id === "string" &&
    ID_PATTERN.test(incident.id) &&
    Number.isSafeInteger(incident.version) &&
    incident.version >= 1 &&
    oneOf(INCIDENT_STATUSES, incident.status) !== null &&
    typeof incident.updatedAt === "string" &&
    !Number.isNaN(Date.parse(incident.updatedAt)) &&
    Array.isArray(incident.authorizedActions) &&
    incident.authorizedActions.every((action) => oneOf(INCIDENT_ACTIONS, action) !== null) &&
    isRecord(incident.closureReview)
  );
}

/**
 * Deterministic action evaluation, in order:
 * 1. malformed incident or unknown action (`invalid-incident`);
 * 2. caller role may not view incidents or perform this action (`unauthorized`);
 * 3. expected version does not match (`version-conflict`);
 * 4. closed incidents accept nothing (`terminal`);
 * 5. updated more than 5 minutes ago (`stale-refresh-required`);
 * 6. action missing from the server's `authorizedActions` (`server-not-authorized`);
 * 7. status is not the action's source state (`invalid-state`);
 * 8. close without an approved closure review (`closure-review-required`).
 */
export function evaluateIncidentAction(
  incident: SecurityIncident,
  action: IncidentAction,
  actor: { role: string | null | undefined },
  expectedVersion: number,
  now: Date = new Date(),
): IncidentActionDecision {
  if (
    !isWellFormedIncident(incident) ||
    (INCIDENT_ACTIONS as readonly string[]).includes(action) === false
  ) {
    return { allowed: false, code: "invalid-incident" };
  }
  if (
    !canViewIncidentResponse(actor.role) ||
    !canPerformIncidentAction(actor.role, action)
  ) {
    return { allowed: false, code: "unauthorized" };
  }
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion !== incident.version) {
    return { allowed: false, code: "version-conflict" };
  }
  if (incident.status === "closed") return { allowed: false, code: "terminal" };
  if (isIncidentStale(incident, now)) return { allowed: false, code: "stale-refresh-required" };
  if (!incident.authorizedActions.includes(action)) {
    return { allowed: false, code: "server-not-authorized" };
  }
  if (ACTION_SOURCE_STATUS[action] !== incident.status) {
    return { allowed: false, code: "invalid-state" };
  }
  if (action === "close" && incident.closureReview.state !== "approved") {
    return { allowed: false, code: "closure-review-required" };
  }
  return { allowed: true, code: "allowed" };
}

export type IncidentSummary = {
  total: number;
  active: number;
  closed: number;
  bySeverity: Record<IncidentSeverity, number>;
};

export function summarizeIncidents(incidents: readonly SecurityIncident[]): IncidentSummary {
  const bySeverity: Record<IncidentSeverity, number> = { SEV1: 0, SEV2: 0, SEV3: 0, SEV4: 0 };
  let active = 0;
  for (const incident of incidents) {
    bySeverity[incident.severity] += 1;
    if (incident.status !== "closed") active += 1;
  }
  return { total: incidents.length, active, closed: incidents.length - active, bySeverity };
}

/** Applies a newer snapshot only. Equal/older versions (replays) are ignored. */
export function replaceIncidentSnapshot(
  incidents: readonly SecurityIncident[],
  next: SecurityIncident,
): readonly SecurityIncident[] {
  const index = incidents.findIndex((incident) => incident.id === next.id);
  if (index === -1) return incidents;
  const current = incidents[index];
  if (!current || next.version <= current.version || !isWellFormedIncident(next)) {
    return incidents;
  }
  const copy = incidents.slice();
  copy[index] = next;
  return copy;
}

export function incidentSeverityLabel(severity: IncidentSeverity): string {
  return severity;
}

export function incidentStatusLabel(status: IncidentStatus): string {
  switch (status) {
    case "open":
      return "Open";
    case "investigating":
      return "Investigating";
    case "contained":
      return "Contained";
    case "monitoring":
      return "Monitoring";
    case "resolved":
      return "Resolved";
    case "closed":
      return "Closed";
  }
}

export function incidentActionLabel(action: IncidentAction): string {
  switch (action) {
    case "acknowledge":
      return "Acknowledge";
    case "contain":
      return "Contain";
    case "monitor":
      return "Start monitoring";
    case "resolve":
      return "Resolve";
    case "close":
      return "Close incident";
  }
}

export function containmentStatusLabel(status: IncidentContainmentStatus): string {
  switch (status) {
    case "pending":
      return "Pending";
    case "applied":
      return "Applied";
    case "failed":
      return "Failed";
  }
}

export function communicationStatusLabel(status: IncidentCommunicationStatus): string {
  switch (status) {
    case "pending":
      return "Pending";
    case "drafted":
      return "Drafted";
    case "published":
      return "Published";
    case "updated":
      return "Updated";
    case "closed":
      return "Closed";
  }
}

export function closureReviewLabel(state: IncidentClosureReviewState): string {
  switch (state) {
    case "not-started":
      return "Not started";
    case "in-review":
      return "In review";
    case "approved":
      return "Approved";
    case "rejected":
      return "Rejected";
  }
}

// ---------------------------------------------------------------------------
// Validation and role redaction
// ---------------------------------------------------------------------------

type EvidenceParse =
  | { status: "ok"; evidence: IncidentEvidence }
  | { status: "withheld" }
  | { status: "invalid" };

export function parseIncidentEvidence(
  raw: unknown,
  role: string | null | undefined,
): EvidenceParse {
  if (!isRecord(raw)) return { status: "invalid" };
  if (
    Object.keys(raw).some((key) =>
      FORBIDDEN_EVIDENCE_KEYS.has(key.toLowerCase().replace(/[-_]/g, "")),
    )
  ) {
    return { status: "withheld" };
  }

  const id = safeId(raw.id);
  const kind = oneOf(INCIDENT_EVIDENCE_KINDS, raw.kind);
  const sensitivity = oneOf(INCIDENT_EVIDENCE_SENSITIVITIES, raw.sensitivity);
  const label = safeText(raw.label, 120);
  const collectedAt = safeTimestamp(raw.collectedAt);
  const rawReference = raw.reference === undefined ? null : raw.reference;
  const reference =
    rawReference === null || safeReference(rawReference) !== null
      ? (rawReference as string | null)
      : undefined;

  if (!id || !kind || !sensitivity || !label || !collectedAt || reference === undefined) {
    return { status: "invalid" };
  }

  if (!canViewIncidentResponse(role) || (sensitivity === "restricted" && role !== "ADMIN")) {
    return {
      status: "ok",
      evidence: {
        id,
        kind,
        sensitivity,
        label: "Restricted evidence",
        reference: null,
        redacted: true,
        collectedAt,
      },
    };
  }

  return {
    status: "ok",
    evidence: { id, kind, sensitivity, label, reference, redacted: false, collectedAt },
  };
}

export function redactIncidentForRole(
  incident: SecurityIncident,
  role: string | null | undefined,
): SecurityIncident {
  const canView = canViewIncidentResponse(role);
  const evidence = incident.evidence.map((item) =>
    !canView || (item.sensitivity === "restricted" && role !== "ADMIN")
      ? { ...item, label: "Restricted evidence", reference: null, redacted: true }
      : item,
  );
  return {
    ...incident,
    evidence,
    authorizedActions: canView ? incident.authorizedActions : [],
  };
}

function parseTimeline(raw: unknown): IncidentTimelineEvent[] | null {
  if (!Array.isArray(raw) || raw.length > INCIDENT_MAX_TIMELINE_EVENTS) return null;
  const seen = new Set<string>();
  const events: IncidentTimelineEvent[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) return null;
    const id = safeId(entry.id);
    const at = safeTimestamp(entry.at);
    const actor = safeText(entry.actor, 64);
    const kind = oneOf(INCIDENT_TIMELINE_KINDS, entry.kind);
    const summary = safeText(entry.summary, 200);
    const rawReference = entry.referenceId === undefined ? null : entry.referenceId;
    const referenceId =
      rawReference === null || safeId(rawReference) !== null
        ? (rawReference as string | null)
        : undefined;
    if (!id || !at || !actor || !kind || !summary || referenceId === undefined) return null;
    if (seen.has(id)) continue;
    seen.add(id);
    events.push({ id, at, actor, kind, summary, referenceId });
  }
  events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.id.localeCompare(b.id));
  return events;
}

function parseContainment(raw: unknown): IncidentContainmentAction[] | null {
  if (!Array.isArray(raw) || raw.length > INCIDENT_MAX_CONTAINMENT_ACTIONS) return null;
  const seen = new Set<string>();
  const actions: IncidentContainmentAction[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) return null;
    const id = safeId(entry.id);
    const label = safeText(entry.label, 120);
    const status = oneOf(INCIDENT_CONTAINMENT_STATUSES, entry.status);
    const updatedAt = safeTimestamp(entry.updatedAt);
    if (!id || !label || !status || !updatedAt) return null;
    if (seen.has(id)) continue;
    seen.add(id);
    actions.push({ id, label, status, updatedAt });
  }
  return actions;
}

function parseCommunication(raw: unknown): IncidentCommunication | null {
  if (!isRecord(raw)) return null;
  const status = oneOf(INCIDENT_COMMUNICATION_STATUSES, raw.status);
  const updatedAt = safeTimestamp(raw.updatedAt);
  const rawReference = raw.reference === undefined ? null : raw.reference;
  const reference =
    rawReference === null || safeReference(rawReference) !== null
      ? (rawReference as string | null)
      : undefined;
  if (!status || !updatedAt || reference === undefined) return null;
  return { status, updatedAt, reference };
}

function parseClosureReview(raw: unknown): IncidentClosureReview | null {
  if (!isRecord(raw)) return null;
  const state = oneOf(INCIDENT_CLOSURE_REVIEW_STATES, raw.state);
  const rawReviewer = raw.reviewerLabel === undefined ? null : raw.reviewerLabel;
  const reviewerLabel =
    rawReviewer === null || safeText(rawReviewer, 80) !== null
      ? (rawReviewer as string | null)
      : undefined;
  const rawReviewedAt = raw.reviewedAt === undefined ? null : raw.reviewedAt;
  const reviewedAt =
    rawReviewedAt === null || safeTimestamp(rawReviewedAt) !== null
      ? (rawReviewedAt as string | null)
      : undefined;
  if (!state || reviewerLabel === undefined || reviewedAt === undefined) return null;
  if ((state === "approved" || state === "rejected") && (!reviewerLabel || !reviewedAt)) {
    return null;
  }
  return { state, reviewerLabel, reviewedAt };
}

type IncidentParse =
  | { status: "ok"; incident: SecurityIncident }
  | { status: "invalid" };

export function parseSecurityIncident(
  raw: unknown,
  role: string | null | undefined,
): IncidentParse {
  if (!isRecord(raw) || !canViewIncidentResponse(role)) return { status: "invalid" };

  const id = safeId(raw.id);
  const title = safeText(raw.title, 160);
  const severity = oneOf(INCIDENT_SEVERITIES, raw.severity);
  const status = oneOf(INCIDENT_STATUSES, raw.status);
  const version = raw.version;
  const ownerId = safeId(raw.ownerId);
  const ownerLabel = safeText(raw.ownerLabel, 80);
  const teamLabel = safeText(raw.teamLabel, 80);
  const openedAt = safeTimestamp(raw.openedAt);
  const updatedAt = safeTimestamp(raw.updatedAt);

  if (
    !id ||
    !title ||
    !severity ||
    !status ||
    typeof version !== "number" ||
    !Number.isSafeInteger(version) ||
    version < 1 ||
    !ownerId ||
    !ownerLabel ||
    !teamLabel ||
    !openedAt ||
    !updatedAt ||
    Date.parse(openedAt) > Date.parse(updatedAt)
  ) {
    return { status: "invalid" };
  }

  if (!Array.isArray(raw.authorizedActions) || raw.authorizedActions.length > INCIDENT_ACTIONS.length) {
    return { status: "invalid" };
  }
  const authorizedActions: IncidentAction[] = [];
  for (const entry of raw.authorizedActions) {
    const action = oneOf(INCIDENT_ACTIONS, entry);
    if (!action) return { status: "invalid" };
    if (!authorizedActions.includes(action)) authorizedActions.push(action);
  }

  if (!Array.isArray(raw.evidence) || raw.evidence.length > INCIDENT_MAX_EVIDENCE) {
    return { status: "invalid" };
  }

  const timeline = parseTimeline(raw.timeline);
  const containmentActions = parseContainment(raw.containmentActions);
  const communication = parseCommunication(raw.communication);
  const closureReview = parseClosureReview(raw.closureReview);
  if (!timeline || !containmentActions || !communication || !closureReview) {
    return { status: "invalid" };
  }

  const evidence: IncidentEvidence[] = [];
  const seenEvidence = new Set<string>();
  let withheldEvidenceCount = 0;
  for (const entry of raw.evidence) {
    const parsed = parseIncidentEvidence(entry, role);
    if (parsed.status !== "ok") {
      withheldEvidenceCount += 1;
    } else if (!seenEvidence.has(parsed.evidence.id)) {
      seenEvidence.add(parsed.evidence.id);
      evidence.push(parsed.evidence);
    }
  }

  return {
    status: "ok",
    incident: {
      id,
      title,
      severity,
      status,
      version,
      ownerId,
      ownerLabel,
      teamLabel,
      openedAt,
      updatedAt,
      timeline,
      containmentActions,
      evidence,
      communication,
      closureReview,
      authorizedActions,
      withheldEvidenceCount,
    },
  };
}

export function parseSecurityIncidentReport(
  raw: unknown,
  requestId: string,
  role: string | null | undefined,
  requestCursor: string | null = null,
): FetchedSecurityIncidentReport {
  const malformed = () =>
    new IncidentRequestError("invalid-response", requestId, "Security incident response was malformed.");
  if (!canViewIncidentResponse(role)) {
    throw new IncidentRequestError(
      "forbidden",
      requestId,
      "You do not have access to security incident response.",
    );
  }
  if (!isRecord(raw) || !Array.isArray(raw.incidents)) throw malformed();

  let nextCursor: string | null;
  if (raw.nextCursor === null || raw.nextCursor === undefined) {
    nextCursor = null;
  } else if (isValidOpaqueCursor(raw.nextCursor)) {
    // A server echoing the request cursor would paginate forever.
    nextCursor = raw.nextCursor === requestCursor ? null : raw.nextCursor;
  } else {
    throw malformed();
  }

  const incidents: SecurityIncident[] = [];
  const seen = new Set<string>();
  let invalidCount = 0;
  let withheldEvidenceCount = 0;
  for (const entry of raw.incidents) {
    const parsed = parseSecurityIncident(entry, role);
    if (parsed.status === "invalid") {
      invalidCount += 1;
    } else if (!seen.has(parsed.incident.id)) {
      seen.add(parsed.incident.id);
      incidents.push(parsed.incident);
      withheldEvidenceCount += parsed.incident.withheldEvidenceCount;
    }
  }

  return {
    incidents,
    nextCursor,
    requestId,
    invalidCount,
    withheldEvidenceCount,
  };
}

export function parseIncidentTransitionResponse(
  raw: unknown,
  requestId: string,
  expectedIncident: Pick<SecurityIncident, "id" | "version">,
  role: string | null | undefined,
): FetchedIncidentTransition {
  const malformed = () =>
    new IncidentRequestError("invalid-response", requestId, "Incident transition response was malformed.");
  if (!isRecord(raw)) throw malformed();
  const transitionId = safeId(raw.transitionId);
  const parsed = parseSecurityIncident(raw.incident, role);
  if (!transitionId || parsed.status === "invalid") throw malformed();
  if (
    parsed.incident.id !== expectedIncident.id ||
    parsed.incident.version !== expectedIncident.version + 1
  ) {
    throw malformed();
  }
  return { incident: parsed.incident, transitionId, requestId };
}

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

export function buildSecurityIncidentQuery(
  options: { limit?: number; cursor?: string | null } = {},
  requestId = "",
): string {
  const reject = (message: string) =>
    new IncidentRequestError("invalid-request", requestId, message);
  const params = new URLSearchParams();
  const limit = options.limit ?? INCIDENT_PAGE_LIMIT_DEFAULT;
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > INCIDENT_PAGE_LIMIT_MAX
  ) {
    throw reject(`Page size must be a whole number from 1 to ${INCIDENT_PAGE_LIMIT_MAX}.`);
  }
  params.set("limit", String(limit));
  if (options.cursor !== undefined && options.cursor !== null) {
    if (!isValidOpaqueCursor(options.cursor)) throw reject("Invalid pagination cursor.");
    params.set("cursor", options.cursor);
  }
  return `?${params.toString()}`;
}

function toRequestError(error: unknown, requestId: string): IncidentRequestError {
  if (error instanceof IncidentRequestError) return error;
  if (error instanceof ApiConflictError) {
    return new IncidentRequestError(
      "conflict",
      requestId,
      "This incident changed since it was loaded. Refresh first.",
    );
  }
  if (error instanceof ApiError) {
    switch (error.status) {
      case 401:
        return new IncidentRequestError("unauthorized", requestId, "Your session has ended.");
      case 403:
        return new IncidentRequestError(
          "forbidden",
          requestId,
          "You do not have access to security incident response.",
        );
      case 409:
        return new IncidentRequestError(
          "conflict",
          requestId,
          "This incident changed since it was loaded. Refresh first.",
        );
      case 404:
      case 501:
        return new IncidentRequestError(
          "unavailable",
          requestId,
          "Security incident response is not available.",
        );
      case 400:
      case 422:
        return new IncidentRequestError(
          "invalid-request",
          requestId,
          "The security incident request was rejected.",
        );
      default:
        return new IncidentRequestError(
          "failed",
          requestId,
          "Unable to load security incident response.",
        );
    }
  }
  return new IncidentRequestError("failed", requestId, "Unable to load security incident response.");
}

export type FetchSecurityIncidentsOptions = {
  token: string;
  role: string | null | undefined;
  signal: AbortSignal;
  cursor?: string | null;
  limit?: number;
};

export async function fetchSecurityIncidents(
  options: FetchSecurityIncidentsOptions,
): Promise<FetchedSecurityIncidentReport> {
  const requestId = generateCorrelationId();
  try {
    if (!options.token) {
      throw new IncidentRequestError("unauthorized", requestId, "Your session has ended.");
    }
    if (!canViewIncidentResponse(options.role)) {
      throw new IncidentRequestError(
        "forbidden",
        requestId,
        "You do not have access to security incident response.",
      );
    }
    const query = buildSecurityIncidentQuery(options, requestId);
    const raw = await retryRead(
      (signal) =>
        apiClient<unknown>({
          path: `/security-incidents${query}`,
          method: "GET",
          headers: { ...bearer(options.token), "X-Request-Id": requestId },
          signal,
        }),
      options.signal,
    );
    return parseSecurityIncidentReport(raw, requestId, options.role, options.cursor ?? null);
  } catch (error) {
    if (
      options.signal.aborted ||
      (error instanceof DOMException && error.name === "AbortError")
    ) {
      throw error;
    }
    throw toRequestError(error, requestId);
  }
}

export type SubmitIncidentTransitionOptions = {
  token: string;
  role: string | null | undefined;
  incident: SecurityIncident;
  action: IncidentAction;
  signal: AbortSignal;
  now?: Date;
};

export async function submitIncidentTransition(
  options: SubmitIncidentTransitionOptions,
): Promise<FetchedIncidentTransition> {
  const requestId = generateCorrelationId();
  try {
    if (!options.token) {
      throw new IncidentRequestError("unauthorized", requestId, "Your session has ended.");
    }
    const decision = evaluateIncidentAction(
      options.incident,
      options.action,
      { role: options.role },
      options.incident.version,
      options.now ?? new Date(),
    );
    if (!decision.allowed) {
      const kind: IncidentErrorKind =
        decision.code === "unauthorized"
          ? "forbidden"
          : decision.code === "version-conflict"
            ? "conflict"
            : decision.code === "invalid-incident"
              ? "invalid-request"
              : "rejected";
      throw new IncidentRequestError(
        kind,
        requestId,
        INCIDENT_ACTION_DENIAL_REASONS[decision.code],
      );
    }

    const raw = await retryMutation(
      (signal) =>
        apiClient<unknown>({
          path: `/security-incidents/${encodeURIComponent(options.incident.id)}/transitions`,
          method: "POST",
          headers: {
            ...bearer(options.token),
            "X-Request-Id": requestId,
            "Idempotency-Key": requestId,
          },
          body: JSON.stringify({
            action: options.action,
            expectedVersion: options.incident.version,
          }),
          signal,
        }),
      options.signal,
    );
    return parseIncidentTransitionResponse(raw, requestId, options.incident, options.role);
  } catch (error) {
    if (
      options.signal.aborted ||
      (error instanceof DOMException && error.name === "AbortError")
    ) {
      throw error;
    }
    throw toRequestError(error, requestId);
  }
}
