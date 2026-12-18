import {
  IMMUTABLE_LEDGER_DISCLOSURE,
  privacyIdentityChallengeMessage,
  type PrivacyIdentityChallenge,
  type PrivacyIdentityConfirmation,
  type PrivacyRequestListResponse,
  type PrivacyRequestRecord,
  type PrivacyRequestResult,
  type PrivacyRequestTimelineEvent,
} from "@/lib/api/privacy-requests";

export const TEST_USER_ID = "user-privacy-1";
export const TEST_WALLET = `G${"C".repeat(55)}`;
export const TEST_SHA256 = "b".repeat(64);

export function makeTimelineEvent(
  patch: Partial<PrivacyRequestTimelineEvent> = {},
): PrivacyRequestTimelineEvent {
  return {
    id: "evt-1",
    status: "SUBMITTED",
    occurredAt: "2026-06-01T10:00:00.000Z",
    summary: "Request received by privacy operations.",
    ...patch,
  };
}

export function makePrivacyRequest(
  patch: Partial<PrivacyRequestRecord> = {},
): PrivacyRequestRecord {
  return {
    id: "priv-req-1",
    userId: TEST_USER_ID,
    type: "EXPORT",
    status: "READY",
    submittedAt: "2026-06-01T10:00:00.000Z",
    dueAt: "2026-07-01T10:00:00.000Z",
    updatedAt: "2026-06-02T10:00:00.000Z",
    resultAvailable: true,
    resultExpiresAt: "2099-07-01T10:00:00.000Z",
    immutableLedgerScopeNote: null,
    timeline: [
      makeTimelineEvent(),
      makeTimelineEvent({
        id: "evt-2",
        status: "READY",
        occurredAt: "2026-06-02T10:00:00.000Z",
        summary: "Export package ready for authorized retrieval.",
      }),
    ],
    auditRef: "audit-priv-1",
    ...patch,
  };
}

export function makeDeletionRequest(
  patch: Partial<PrivacyRequestRecord> = {},
): PrivacyRequestRecord {
  return makePrivacyRequest({
    id: "priv-del-1",
    type: "DELETION",
    status: "PARTIALLY_COMPLETED",
    resultAvailable: true,
    immutableLedgerScopeNote: IMMUTABLE_LEDGER_DISCLOSURE,
    auditRef: "audit-del-1",
    ...patch,
  });
}

export function makeIdentityConfirmation(
  patch: Partial<PrivacyIdentityConfirmation> = {},
): PrivacyIdentityConfirmation {
  return {
    grantId: "grant-priv-1",
    userId: TEST_USER_ID,
    verifiedAt: "2026-06-01T10:00:00.000Z",
    expiresAt: "2099-06-01T10:15:00.000Z",
    auditRef: "audit-id-1",
    ...patch,
  };
}

export function makeIdentityChallenge(
  patch: Partial<Omit<PrivacyIdentityChallenge, "message">> & { message?: string } = {},
): PrivacyIdentityChallenge {
  const base: Omit<PrivacyIdentityChallenge, "message"> = {
    id: "chal-priv-1",
    userId: TEST_USER_ID,
    walletAddress: TEST_WALLET,
    network: "testnet",
    expiresAt: "2099-06-01T10:10:00.000Z",
    ...patch,
  };
  return {
    ...base,
    message: patch.message ?? privacyIdentityChallengeMessage(base),
  };
}

export function makePrivacyListResponse(
  patch: Partial<PrivacyRequestListResponse> = {},
): PrivacyRequestListResponse {
  return {
    userId: TEST_USER_ID,
    requests: [],
    identityConfirmation: null,
    auditRef: "audit-ws-1",
    ...patch,
  };
}

export function makePrivacyResult(
  patch: Partial<PrivacyRequestResult> = {},
): PrivacyRequestResult {
  return {
    requestId: "priv-req-1",
    userId: TEST_USER_ID,
    downloadUrl: "https://downloads.earnproof.example/privacy/priv-req-1.zip",
    expiresAt: "2099-06-02T10:00:00.000Z",
    sha256: TEST_SHA256,
    summary: "Privacy export package prepared for your off-chain records.",
    auditRef: "audit-res-1",
    ...patch,
  };
}
