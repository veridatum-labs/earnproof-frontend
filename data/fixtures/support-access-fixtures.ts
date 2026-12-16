/**
 * Synthetic test fixtures for support access consent features.
 * 
 * Uses deterministic IDs and timestamps for reproducibility in tests.
 * No production credentials, real wallet data, or secrets.
 */

import {
  type SupportAccessConsent,
  type SupportAccessSession,
  type SupportAccessActivity,
  type SupportAccessAuditEntry,
  type SupportAccessOperator,
  type SupportAccessConsentPage,
  type SupportAccessAuditTrailPage,
} from "@/lib/api/generated/v1-support-access";

/**
 * Fixed timestamps for deterministic test data.
 */
export const TEST_TIMESTAMPS = {
  now: new Date("2024-12-16T10:00:00Z").toISOString(),
  yesterday: new Date("2024-12-15T10:00:00Z").toISOString(),
  tomorrow: new Date("2024-12-17T10:00:00Z").toISOString(),
  nextWeek: new Date("2024-12-23T10:00:00Z").toISOString(),
  nextMonth: new Date("2025-01-16T10:00:00Z").toISOString(),
} as const;

/**
 * Test organization and user IDs.
 */
export const TEST_IDS = {
  organizationId: "org_test_12345",
  userId: "user_test_alice",
  userId2: "user_test_bob",
  operatorId: "op_support_123",
  operatorId2: "op_support_456",
  approverId: "user_admin_charlie",
} as const;

/**
 * Mock operator information.
 */
export const TEST_OPERATORS = {
  supportAgent1: {
    operatorId: "op_support_•••••0123",
    operatorName: "Support Agent Alice",
    department: "Technical Support",
  } as SupportAccessOperator,
  supportAgent2: {
    operatorId: "op_support_•••••0456",
    operatorName: "Support Agent Bob",
    department: "Investigations",
  } as SupportAccessOperator,
  supportAgent3: {
    operatorId: "op_support_•••••0789",
    operatorName: "Support Agent Charlie",
    department: "Security",
  } as SupportAccessOperator,
};

/**
 * Active consent: approved, within time window.
 */
export const FIXTURE_ACTIVE_CONSENT: SupportAccessConsent = {
  id: "consent_uuid_active_001",
  organizationId: TEST_IDS.organizationId,
  userId: TEST_IDS.userId,
  operator: TEST_OPERATORS.supportAgent1,
  scopes: ["activity-log", "session-info"],
  reasonCode: "troubleshoot-auth",
  reasonDescription: "User reported intermittent auth failures",
  status: "active",
  createdAt: TEST_TIMESTAMPS.yesterday,
  startAt: TEST_TIMESTAMPS.now,
  expiresAt: TEST_TIMESTAMPS.nextWeek,
  approvedBy: TEST_IDS.approverId,
};

/**
 * Pending consent: awaiting approval.
 */
export const FIXTURE_PENDING_CONSENT: SupportAccessConsent = {
  id: "consent_uuid_pending_002",
  organizationId: TEST_IDS.organizationId,
  userId: TEST_IDS.userId,
  operator: TEST_OPERATORS.supportAgent2,
  scopes: ["audit-trail", "member-info"],
  reasonCode: "investigate-issue",
  reasonDescription: "Account access anomaly detected",
  status: "pending",
  createdAt: TEST_TIMESTAMPS.now,
  startAt: TEST_TIMESTAMPS.tomorrow,
  expiresAt: TEST_TIMESTAMPS.nextWeek,
};

/**
 * Expired consent: past expiration time.
 */
export const FIXTURE_EXPIRED_CONSENT: SupportAccessConsent = {
  id: "consent_uuid_expired_003",
  organizationId: TEST_IDS.organizationId,
  userId: TEST_IDS.userId,
  operator: TEST_OPERATORS.supportAgent1,
  scopes: ["proof-metadata"],
  reasonCode: "verify-operation",
  status: "expired",
  createdAt: TEST_TIMESTAMPS.yesterday,
  startAt: TEST_TIMESTAMPS.yesterday,
  expiresAt: TEST_TIMESTAMPS.now,
  approvedBy: TEST_IDS.approverId,
};

/**
 * Revoked consent: explicitly terminated by user.
 */
export const FIXTURE_REVOKED_CONSENT: SupportAccessConsent = {
  id: "consent_uuid_revoked_004",
  organizationId: TEST_IDS.organizationId,
  userId: TEST_IDS.userId,
  operator: TEST_OPERATORS.supportAgent3,
  scopes: ["activity-log", "audit-trail", "session-info"],
  reasonCode: "audit-verification",
  status: "revoked",
  createdAt: TEST_TIMESTAMPS.yesterday,
  startAt: TEST_TIMESTAMPS.now,
  expiresAt: TEST_TIMESTAMPS.nextWeek,
  revokedAt: TEST_TIMESTAMPS.now,
  approvedBy: TEST_IDS.approverId,
};

/**
 * Active session information.
 */
export const FIXTURE_ACTIVE_SESSION: SupportAccessSession = {
  consentId: FIXTURE_ACTIVE_CONSENT.id,
  operator: TEST_OPERATORS.supportAgent1,
  scopes: ["activity-log", "session-info"],
  startAt: TEST_TIMESTAMPS.now,
  expiresAt: TEST_TIMESTAMPS.nextWeek,
  lastAccessAt: TEST_TIMESTAMPS.now,
  accessCount: 3,
};

/**
 * Session activity entries.
 */
export const FIXTURE_SESSION_ACTIVITIES: SupportAccessActivity[] = [
  {
    id: "activity_001",
    consentId: FIXTURE_ACTIVE_CONSENT.id,
    timestamp: TEST_TIMESTAMPS.now,
    action: "log-viewed",
    dataCategory: "activity-log",
    outcome: "success",
    details: "User auth activity reviewed",
  },
  {
    id: "activity_002",
    consentId: FIXTURE_ACTIVE_CONSENT.id,
    timestamp: new Date(new Date(TEST_TIMESTAMPS.now).getTime() + 60_000).toISOString(),
    action: "data-accessed",
    dataCategory: "session-info",
    outcome: "success",
  },
  {
    id: "activity_003",
    consentId: FIXTURE_ACTIVE_CONSENT.id,
    timestamp: new Date(new Date(TEST_TIMESTAMPS.now).getTime() + 120_000).toISOString(),
    action: "log-viewed",
    dataCategory: "activity-log",
    outcome: "success",
  },
];

/**
 * Audit trail entries.
 */
export const FIXTURE_AUDIT_ENTRIES: SupportAccessAuditEntry[] = [
  {
    id: "audit_001",
    consentId: FIXTURE_PENDING_CONSENT.id,
    timestamp: TEST_TIMESTAMPS.now,
    action: "consent-requested",
    operator: TEST_OPERATORS.supportAgent2,
    actorId: TEST_OPERATORS.supportAgent2.operatorId,
    status: "pending",
    details: "Support access requested for account investigation",
  },
  {
    id: "audit_002",
    consentId: FIXTURE_ACTIVE_CONSENT.id,
    timestamp: TEST_TIMESTAMPS.yesterday,
    action: "consent-requested",
    operator: TEST_OPERATORS.supportAgent1,
    actorId: TEST_OPERATORS.supportAgent1.operatorId,
    status: "pending",
  },
  {
    id: "audit_003",
    consentId: FIXTURE_ACTIVE_CONSENT.id,
    timestamp: new Date(new Date(TEST_TIMESTAMPS.yesterday).getTime() + 3600_000).toISOString(),
    action: "consent-approved",
    actorId: TEST_IDS.approverId,
    status: "active",
    details: "Approval granted by admin",
  },
  {
    id: "audit_004",
    consentId: FIXTURE_ACTIVE_CONSENT.id,
    timestamp: TEST_TIMESTAMPS.now,
    action: "access-granted",
    actorId: TEST_OPERATORS.supportAgent1.operatorId,
    status: "active",
    details: "Support agent accessed activity logs",
  },
  {
    id: "audit_005",
    consentId: FIXTURE_REVOKED_CONSENT.id,
    timestamp: new Date(new Date(TEST_TIMESTAMPS.yesterday).getTime() + 7200_000).toISOString(),
    action: "consent-revoked",
    actorId: TEST_IDS.userId,
    status: "revoked",
    details: "User revoked support access",
  },
];

/**
 * Paginated consent list response.
 */
export const FIXTURE_CONSENT_PAGE: SupportAccessConsentPage = {
  consents: [
    FIXTURE_ACTIVE_CONSENT,
    FIXTURE_PENDING_CONSENT,
    FIXTURE_EXPIRED_CONSENT,
    FIXTURE_REVOKED_CONSENT,
  ],
  total: 4,
  nextCursor: null,
};

/**
 * Paginated audit trail response.
 */
export const FIXTURE_AUDIT_TRAIL_PAGE: SupportAccessAuditTrailPage = {
  entries: FIXTURE_AUDIT_ENTRIES,
  total: FIXTURE_AUDIT_ENTRIES.length,
  nextCursor: null,
};

/**
 * Helper: Create a custom consent with provided overrides.
 */
export function createMockConsent(
  overrides: Partial<SupportAccessConsent> = {}
): SupportAccessConsent {
  return {
    ...FIXTURE_ACTIVE_CONSENT,
    id: `consent_uuid_${Math.random().toString(36).substring(7)}`,
    ...overrides,
  };
}

/**
 * Helper: Create a custom activity entry with provided overrides.
 */
export function createMockActivity(
  overrides: Partial<SupportAccessActivity> = {}
): SupportAccessActivity {
  return {
    ...FIXTURE_SESSION_ACTIVITIES[0],
    id: `activity_${Math.random().toString(36).substring(7)}`,
    ...overrides,
  };
}

/**
 * Helper: Create a custom audit entry with provided overrides.
 */
export function createMockAuditEntry(
  overrides: Partial<SupportAccessAuditEntry> = {}
): SupportAccessAuditEntry {
  return {
    ...FIXTURE_AUDIT_ENTRIES[0],
    id: `audit_${Math.random().toString(36).substring(7)}`,
    ...overrides,
  };
}
