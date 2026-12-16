/**
 * Tests for support access API client.
 * Verifies request formatting, error handling, and response validation.
 */

import {
  fetchSupportAccessConsents,
  fetchSupportAccessConsent,
  createSupportAccessConsent,
  approveSupportAccessConsent,
  rejectSupportAccessConsent,
  revokeSupportAccessConsent,
  fetchSupportAccessAuditTrail,
} from "@/lib/api/support-access";
import {
  FIXTURE_ACTIVE_CONSENT,
  FIXTURE_PENDING_CONSENT,
  FIXTURE_CONSENT_PAGE,
  FIXTURE_AUDIT_TRAIL_PAGE,
  TEST_IDS,
} from "@/data/fixtures/support-access-fixtures";

// Mock the apiClient and retry functions
jest.mock("@/lib/api/client", () => ({
  apiClient: jest.fn(),
  bearer: jest.fn((token) => ({ Authorization: `Bearer ${token}` })),
  retryRead: jest.fn((fn) => fn(new AbortController().signal)),
  retryMutation: jest.fn((fn) => fn(new AbortController().signal)),
}));

jest.mock("@/lib/telemetry/correlation", () => ({
  generateCorrelationId: jest.fn(() => "correlation-id-123"),
}));

import { apiClient, bearer, retryRead, retryMutation } from "@/lib/api/client";

const mockApiClient = apiClient as jest.MockedFunction<typeof apiClient>;
const mockBearerFn = bearer as jest.MockedFunction<typeof bearer>;
const mockRetryRead = retryRead as jest.MockedFunction<typeof retryRead>;
const mockRetryMutation = retryMutation as jest.MockedFunction<typeof retryMutation>;

describe("Support Access API Client", () => {
  const testToken = "test_token_12345";
  const userId = TEST_IDS.userId;

  beforeEach(() => {
    jest.clearAllMocks();
    mockBearerFn.mockReturnValue({ Authorization: `Bearer ${testToken}` });
  });

  describe("fetchSupportAccessConsents", () => {
    it("fetches consents for user", async () => {
      mockRetryRead.mockImplementationOnce(async (fn) => {
        return fn(new AbortController().signal);
      });

      mockApiClient.mockResolvedValueOnce(FIXTURE_CONSENT_PAGE);

      const result = await fetchSupportAccessConsents(testToken, userId);

      expect(result.consents).toHaveLength(4);
      expect(result.total).toBe(4);
      expect(mockApiClient).toHaveBeenCalledWith(
        expect.objectContaining({
          path: `/users/${userId}/support-access/consents`,
          method: "GET",
          headers: { Authorization: `Bearer ${testToken}` },
        })
      );
    });

    it("applies status filter", async () => {
      mockRetryRead.mockImplementationOnce(async (fn) => {
        return fn(new AbortController().signal);
      });

      mockApiClient.mockResolvedValueOnce({
        ...FIXTURE_CONSENT_PAGE,
        consents: [FIXTURE_ACTIVE_CONSENT],
      });

      await fetchSupportAccessConsents(testToken, userId, { status: "active" });

      const callArgs = mockApiClient.mock.calls[0][0];
      expect(callArgs.path).toContain("status=active");
    });

    it("validates response schema", async () => {
      mockRetryRead.mockImplementationOnce(async (fn) => {
        return fn(new AbortController().signal);
      });

      mockApiClient.mockResolvedValueOnce(FIXTURE_CONSENT_PAGE);

      const result = await fetchSupportAccessConsents(testToken, userId);

      expect(result.consents[0].id).toBe(FIXTURE_ACTIVE_CONSENT.id);
      expect(result.consents[0].status).toBe("active");
    });
  });

  describe("fetchSupportAccessConsent", () => {
    it("fetches single consent by ID", async () => {
      mockRetryRead.mockImplementationOnce(async (fn) => {
        return fn(new AbortController().signal);
      });

      mockApiClient.mockResolvedValueOnce(FIXTURE_ACTIVE_CONSENT);

      const result = await fetchSupportAccessConsent(
        testToken,
        userId,
        FIXTURE_ACTIVE_CONSENT.id
      );

      expect(result.id).toBe(FIXTURE_ACTIVE_CONSENT.id);
      expect(mockApiClient).toHaveBeenCalledWith(
        expect.objectContaining({
          path: `/users/${userId}/support-access/consents/${FIXTURE_ACTIVE_CONSENT.id}`,
          method: "GET",
        })
      );
    });
  });

  describe("createSupportAccessConsent", () => {
    it("creates new consent with request", async () => {
      mockRetryMutation.mockImplementationOnce(async (fn) => {
        return fn(new AbortController().signal);
      });

      mockApiClient.mockResolvedValueOnce(FIXTURE_PENDING_CONSENT);

      const request = {
        scopes: ["activity-log"],
        reasonCode: "troubleshoot-auth" as const,
        durationMinutes: 60,
        operatorId: "op_support_123",
      };

      const result = await createSupportAccessConsent(testToken, userId, request);

      expect(result.status).toBe("pending");
      expect(mockApiClient).toHaveBeenCalledWith(
        expect.objectContaining({
          path: `/users/${userId}/support-access/consents`,
          method: "POST",
          headers: expect.objectContaining({
            Authorization: expect.stringContaining("Bearer"),
            "X-Request-Id": "correlation-id-123",
          }),
          body: expect.stringContaining("troubleshoot-auth"),
        })
      );
    });

    it("validates request before sending", async () => {
      const invalidRequest = {
        scopes: [], // Invalid: empty scopes
        reasonCode: "troubleshoot-auth" as const,
        durationMinutes: 60,
        operatorId: "op_support_123",
      };

      await expect(
        createSupportAccessConsent(testToken, userId, invalidRequest as any)
      ).rejects.toThrow();
    });
  });

  describe("approveSupportAccessConsent", () => {
    it("sends approval to correct endpoint", async () => {
      mockRetryMutation.mockImplementationOnce(async (fn) => {
        return fn(new AbortController().signal);
      });

      mockApiClient.mockResolvedValueOnce({
        consent: { ...FIXTURE_PENDING_CONSENT, status: "active" },
        auditEntry: { id: "audit_123", action: "consent-approved" as const, timestamp: new Date().toISOString(), actorId: "admin", status: "active" },
      });

      await approveSupportAccessConsent(testToken, userId, FIXTURE_PENDING_CONSENT.id);

      expect(mockApiClient).toHaveBeenCalledWith(
        expect.objectContaining({
          path: `/users/${userId}/support-access/consents/${FIXTURE_PENDING_CONSENT.id}/approve`,
          method: "POST",
          headers: expect.objectContaining({
            "X-Request-Id": "correlation-id-123",
          }),
        })
      );
    });
  });

  describe("rejectSupportAccessConsent", () => {
    it("sends rejection with optional reason", async () => {
      mockRetryMutation.mockImplementationOnce(async (fn) => {
        return fn(new AbortController().signal);
      });

      mockApiClient.mockResolvedValueOnce({
        consent: { ...FIXTURE_PENDING_CONSENT, status: "rejected" },
        auditEntry: { id: "audit_124", action: "consent-revoked" as const, timestamp: new Date().toISOString(), actorId: "admin", status: "rejected" },
      });

      await rejectSupportAccessConsent(
        testToken,
        userId,
        FIXTURE_PENDING_CONSENT.id,
        "Not needed"
      );

      const callArgs = mockApiClient.mock.calls[0][0];
      expect(callArgs.path).toContain("reject");
      expect(callArgs.body).toContain("Not needed");
    });
  });

  describe("revokeSupportAccessConsent", () => {
    it("revokes active consent", async () => {
      mockRetryMutation.mockImplementationOnce(async (fn) => {
        return fn(new AbortController().signal);
      });

      mockApiClient.mockResolvedValueOnce({
        ...FIXTURE_ACTIVE_CONSENT,
        status: "revoked",
        revokedAt: new Date().toISOString(),
      });

      const request = { consentId: FIXTURE_ACTIVE_CONSENT.id };

      const result = await revokeSupportAccessConsent(testToken, userId, request);

      expect(result.status).toBe("revoked");
      expect(mockApiClient).toHaveBeenCalledWith(
        expect.objectContaining({
          path: `/users/${userId}/support-access/consents/${FIXTURE_ACTIVE_CONSENT.id}/revoke`,
          method: "POST",
        })
      );
    });

    it("validates request schema", async () => {
      const invalidRequest = { consentId: "invalid-id" }; // Not a UUID

      await expect(
        revokeSupportAccessConsent(testToken, userId, invalidRequest as any)
      ).rejects.toThrow();
    });
  });

  describe("fetchSupportAccessAuditTrail", () => {
    it("fetches audit trail with pagination", async () => {
      mockRetryRead.mockImplementationOnce(async (fn) => {
        return fn(new AbortController().signal);
      });

      mockApiClient.mockResolvedValueOnce(FIXTURE_AUDIT_TRAIL_PAGE);

      const result = await fetchSupportAccessAuditTrail(testToken, userId);

      expect(result.entries).toHaveLength(FIXTURE_AUDIT_ENTRIES.length);
      expect(mockApiClient).toHaveBeenCalledWith(
        expect.objectContaining({
          path: `/users/${userId}/support-access/audit-trail`,
          method: "GET",
        })
      );
    });

    it("applies filters to audit trail query", async () => {
      mockRetryRead.mockImplementationOnce(async (fn) => {
        return fn(new AbortController().signal);
      });

      mockApiClient.mockResolvedValueOnce(FIXTURE_AUDIT_TRAIL_PAGE);

      await fetchSupportAccessAuditTrail(testToken, userId, {
        consentId: FIXTURE_ACTIVE_CONSENT.id,
        action: "access-granted",
      });

      const callArgs = mockApiClient.mock.calls[0][0];
      expect(callArgs.path).toContain(`consentId=${FIXTURE_ACTIVE_CONSENT.id}`);
      expect(callArgs.path).toContain("action=access-granted");
    });
  });

  describe("Error Handling", () => {
    it("throws validation error for malformed response", async () => {
      mockRetryRead.mockImplementationOnce(async (fn) => {
        return fn(new AbortController().signal);
      });

      mockApiClient.mockResolvedValueOnce({
        consents: [
          {
            ...FIXTURE_ACTIVE_CONSENT,
            status: "invalid-status", // Invalid status
          },
        ],
      });

      await expect(fetchSupportAccessConsents(testToken, userId)).rejects.toThrow();
    });

    it("propagates network errors", async () => {
      mockRetryRead.mockImplementationOnce(async (fn) => {
        return fn(new AbortController().signal);
      });

      mockApiClient.mockRejectedValueOnce(new Error("Network error"));

      await expect(fetchSupportAccessConsents(testToken, userId)).rejects.toThrow("Network error");
    });
  });

  describe("Authorization", () => {
    it("includes bearer token in all requests", async () => {
      mockRetryRead.mockImplementationOnce(async (fn) => {
        return fn(new AbortController().signal);
      });

      mockApiClient.mockResolvedValueOnce(FIXTURE_CONSENT_PAGE);

      await fetchSupportAccessConsents(testToken, userId);

      expect(mockBearerFn).toHaveBeenCalledWith(testToken);
      expect(mockApiClient).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: `Bearer ${testToken}`,
          }),
        })
      );
    });
  });
});

const FIXTURE_AUDIT_ENTRIES = [
  {
    id: "audit_001",
    consentId: FIXTURE_PENDING_CONSENT.id,
    timestamp: new Date().toISOString(),
    action: "consent-requested" as const,
    actorId: "op_support_123",
    status: "pending" as const,
  },
];
