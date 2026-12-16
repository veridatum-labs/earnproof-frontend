/**
 * AUTO-GENERATED. Do not edit.
 * Source: lib/api/openapi/earnproof-api.v1.json
 * Spec version: 1.0.0
 * 
 * Support access consent types for time-bound operator access to user data.
 * These types are versioned alongside the API contract and auto-generated.
 */

export const SUPPORT_ACCESS_API_SPEC_VERSION = "1.0.0" as const;

/**
 * Enumerated scopes that can be requested for support access.
 * Each scope grants specific data access and must be explicitly requested and approved.
 */
export const SUPPORT_ACCESS_SCOPES = [
  "activity-log", // View user activity logs
  "audit-trail", // View user audit trail
  "proof-metadata", // View proof metadata (not proof claims)
  "member-info", // View organization member information
  "session-info", // View session information
] as const;

export type SupportAccessScope = (typeof SUPPORT_ACCESS_SCOPES)[number];

/**
 * Reason codes for support access requests.
 * Helps track the business reason for each access grant.
 */
export const SUPPORT_ACCESS_REASON_CODES = [
  "troubleshoot-auth", // Authentication troubleshooting
  "investigate-issue", // General issue investigation
  "verify-operation", // Verify operation or transaction
  "audit-verification", // Audit and compliance verification
  "incident-response", // Security incident response
] as const;

export type SupportAccessReasonCode = (typeof SUPPORT_ACCESS_REASON_CODES)[number];

/**
 * Status of a support access consent in its lifecycle.
 */
export const SUPPORT_ACCESS_STATUSES = ["pending", "active", "revoked", "expired"] as const;

export type SupportAccessStatus = (typeof SUPPORT_ACCESS_STATUSES)[number];

/**
 * Operator identity information for support access.
 * Masked to protect operator privacy while allowing user verification.
 */
export interface SupportAccessOperator {
  operatorId: string; // Masked operator ID (first 4 + last 4)
  operatorName: string; // Display name (may be masked)
  department?: string; // Support department or team
}

/**
 * Requested support access consent.
 * Represents a request for time-bound access to specific user data.
 */
export interface SupportAccessConsent {
  id: string; // UUID
  organizationId: string;
  userId: string;
  operator: SupportAccessOperator;
  scopes: SupportAccessScope[];
  reasonCode: SupportAccessReasonCode;
  reasonDescription?: string;
  status: SupportAccessStatus;
  createdAt: string; // ISO 8601 timestamp
  startAt: string; // When access begins
  expiresAt: string; // When access expires
  revokedAt?: string | null; // When revoked (if applicable)
  approvedBy?: string; // User ID of approver (if approved)
}

/**
 * Active support access session.
 * Represents an active, approved access grant with activity tracking.
 */
export interface SupportAccessSession {
  consentId: string;
  operator: SupportAccessOperator;
  scopes: SupportAccessScope[];
  startAt: string;
  expiresAt: string;
  lastAccessAt?: string | null; // Last activity within session
  accessCount: number; // Number of data access operations in this session
}

/**
 * Activity event for support access session.
 * Tracks what the operator accessed during the session.
 */
export interface SupportAccessActivity {
  id: string;
  consentId: string;
  timestamp: string;
  action: "data-accessed" | "log-viewed" | "audit-verified" | "proof-metadata-viewed";
  dataCategory: string; // General category (e.g., "activity-log", "member-data")
  outcome: "success" | "denied" | "error";
  details?: string;
}

/**
 * Audit entry for support access activity.
 * Redacted for privacy; full details available through backend audit trail.
 */
export interface SupportAccessAuditEntry {
  id: string;
  consentId: string;
  timestamp: string;
  action: "consent-requested" | "consent-approved" | "consent-revoked" | "access-granted" | "session-ended";
  operator?: SupportAccessOperator;
  actorId: string; // User who performed the action
  status: SupportAccessStatus;
  details?: string;
}

/**
 * Decision to approve or reject a support access consent.
 */
export interface SupportAccessDecision {
  consentId: string;
  decision: "approve" | "reject";
  approvedBy: string; // User ID of approver
  approvedAt: string; // ISO 8601 timestamp
  reason?: string; // Optional reason for rejection
}

/**
 * Response from support access operations (approve/reject).
 */
export interface SupportAccessResponse {
  consent: SupportAccessConsent;
  decision?: SupportAccessDecision;
  auditEntry: SupportAccessAuditEntry;
}

/**
 * Paginated response for consent lists.
 */
export interface SupportAccessConsentPage {
  consents: SupportAccessConsent[];
  total: number;
  nextCursor?: string | null;
}

/**
 * Paginated response for audit trail.
 */
export interface SupportAccessAuditTrailPage {
  entries: SupportAccessAuditEntry[];
  total: number;
  nextCursor?: string | null;
}
