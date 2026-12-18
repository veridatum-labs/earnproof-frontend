import { apiClient } from "@/lib/api/client";
import {
  classifyDeadlineStatus,
  createPrivacyIdentityChallenge,
  createPrivacyRequest,
  isIdentityConfirmationValid,
  isPrivacyResultExpired,
  isSafePrivacyDownloadUrl,
  listPrivacyRequests,
  retrievePrivacyRequestResult,
  verifyPrivacyIdentityChallenge,
} from "../privacy-requests";
import {
  makeDeletionRequest,
  makeIdentityChallenge,
  makeIdentityConfirmation,
  makePrivacyListResponse,
  makePrivacyRequest,
  makePrivacyResult,
  TEST_USER_ID,
  TEST_WALLET,
} from "@/tests/fixtures/privacy-requests-api";

jest.mock("@/lib/api/client", () => ({
  ...jest.requireActual("@/lib/api/client"),
  apiClient: jest.fn(),
}));

const mockedApiClient = apiClient as jest.MockedFunction<typeof apiClient>;

describe("privacy-requests API client & boundary logic", () => {
  beforeEach(() => {
    mockedApiClient.mockReset();
  });

  it("enforces exact boundary for identity confirmation, result expiry, and deadlines", () => {
    const expiry = "2026-06-01T10:15:00.000Z";
    const expiryMs = Date.parse(expiry);
    const confirmation = makeIdentityConfirmation({
      verifiedAt: "2026-06-01T10:00:00.000Z",
      expiresAt: expiry,
    });

    expect(isIdentityConfirmationValid(confirmation, TEST_USER_ID, expiryMs - 1)).toBe(true);
    expect(isIdentityConfirmationValid(confirmation, TEST_USER_ID, expiryMs)).toBe(false);
    expect(isIdentityConfirmationValid(confirmation, "other-user", expiryMs - 1)).toBe(false);

    const request = makePrivacyRequest({ status: "PROCESSING", dueAt: expiry, resultExpiresAt: expiry });
    expect(isPrivacyResultExpired(request, expiryMs - 1)).toBe(false);
    expect(isPrivacyResultExpired(request, expiryMs)).toBe(true);

    expect(classifyDeadlineStatus(request, expiryMs - 1)).toBe("due_soon");
    expect(classifyDeadlineStatus(request, expiryMs)).toBe("overdue");
    expect(
      classifyDeadlineStatus(makePrivacyRequest({ status: "COMPLETED", dueAt: expiry }), expiryMs + 1000),
    ).toBe("completed");
  });

  it("validates safe download URLs and rejects unsafe schemes", () => {
    expect(isSafePrivacyDownloadUrl("https://downloads.earnproof.example/file.zip")).toBe(true);
    expect(isSafePrivacyDownloadUrl("/api/v1/privacy/download")).toBe(true);
    expect(isSafePrivacyDownloadUrl("//evil.example/file.zip")).toBe(false);
    expect(isSafePrivacyDownloadUrl("javascript:alert(1)")).toBe(false);
  });

  it("lists requests sorted newest-first and rejects cross-user workspace responses", async () => {
    const older = makePrivacyRequest({ id: "req-old", submittedAt: "2026-05-01T00:00:00.000Z" });
    const newer = makePrivacyRequest({ id: "req-new", submittedAt: "2026-06-01T00:00:00.000Z" });
    mockedApiClient.mockResolvedValueOnce(
      makePrivacyListResponse({ requests: [older, newer] }),
    );

    const list = await listPrivacyRequests("tok-1", TEST_USER_ID);
    expect(list.requests.map((r) => r.id)).toEqual(["req-new", "req-old"]);

    mockedApiClient.mockResolvedValueOnce(makePrivacyListResponse({ userId: "other-user" }));
    await expect(listPrivacyRequests("tok-1", TEST_USER_ID)).rejects.toThrow(/scope mismatch/i);
  });

  it("blocks deletion request submission without immutable-ledger acknowledgement", async () => {
    await expect(
      createPrivacyRequest(
        "tok-1",
        TEST_USER_ID,
        { type: "DELETION", details: "Remove my data", acknowledgedImmutableLedger: false },
        "idem-1",
      ),
    ).rejects.toThrow(/immutable ledger data cannot be deleted/i);
    expect(mockedApiClient).not.toHaveBeenCalled();

    const created = makeDeletionRequest();
    mockedApiClient.mockResolvedValueOnce(created);
    const result = await createPrivacyRequest(
      "tok-1",
      TEST_USER_ID,
      { type: "DELETION", details: "Remove off-chain data", acknowledgedImmutableLedger: true },
      "idem-2",
    );
    expect(result.id).toBe(created.id);
  });

  it("verifies canonical challenge messages and requires recent authorization for result retrieval", async () => {
    mockedApiClient.mockResolvedValueOnce(makeIdentityChallenge({ message: "tampered" }));
    await expect(
      createPrivacyIdentityChallenge("tok-1", TEST_USER_ID, TEST_WALLET),
    ).rejects.toThrow(/Invalid or expired identity confirmation challenge/i);

    const challenge = makeIdentityChallenge();
    const confirmation = makeIdentityConfirmation();
    mockedApiClient.mockResolvedValueOnce(confirmation);
    const verified = await verifyPrivacyIdentityChallenge("tok-1", TEST_USER_ID, challenge, "sig-1");
    expect(verified).toEqual(confirmation);

    const request = makePrivacyRequest();
    // Missing or expired identity confirmation fails closed without API call
    await expect(
      retrievePrivacyRequestResult("tok-1", TEST_USER_ID, request, null),
    ).rejects.toThrow(/Recent identity confirmation is required/i);
    expect(mockedApiClient).toHaveBeenCalledTimes(2);

    // Valid confirmation succeeds
    const expectedResult = makePrivacyResult();
    mockedApiClient.mockResolvedValueOnce(expectedResult);
    const result = await retrievePrivacyRequestResult("tok-1", TEST_USER_ID, request, confirmation);
    expect(result).toEqual(expectedResult);
  });
});
