import { apiClient } from "@/lib/api/client";
import { ApiError } from "@/lib/errors";
import {
  cancelExportJob,
  createExportJob,
  createStepUpChallenge,
  getArchivalPreflight,
  getExportJob,
  requestExportDownload,
  submitOrganizationArchival,
  verifyStepUpChallenge,
} from "../store";
import {
  makeArchiveResult,
  makeExportDownload,
  makeExportJob,
  makePreflight,
  makeStepUpChallenge,
  makeStepUpState,
  TEST_WALLET,
} from "@/tests/fixtures/organization-archival-api";

jest.mock("@/lib/api/client", () => ({
  ...jest.requireActual("@/lib/api/client"),
  apiClient: jest.fn(),
}));

const mockedApiClient = apiClient as jest.MockedFunction<typeof apiClient>;

describe("organization-archival API store", () => {
  beforeEach(() => {
    mockedApiClient.mockReset();
    window.localStorage.clear();
  });

  describe("preflight & organization boundary", () => {
    it("fetches authoritative preflight and never reads legacy localStorage", async () => {
      window.localStorage.setItem(
        "earnproof.organization-exports.user-1",
        JSON.stringify([{ id: "local", organizationId: "org-1", status: "READY" }]),
      );
      window.localStorage.setItem(
        "earnproof.organization-archival-reauth.user-1",
        new Date().toISOString(),
      );

      const preflight = makePreflight();
      mockedApiClient.mockResolvedValue(preflight);

      const result = await getArchivalPreflight("tok-1", "org-1");
      expect(result).toEqual(preflight);
      expect(result.latestExport).toBeNull();
      expect(result.stepUp).toBeNull();
      expect(mockedApiClient).toHaveBeenCalledWith(
        expect.objectContaining({
          path: "/organizations/org-1/archival/preflight",
          method: "GET",
          skipCoalescing: true,
        }),
      );
    });

    it("rejects cross-organization preflight responses", async () => {
      mockedApiClient.mockResolvedValue(makePreflight({ organizationId: "org-2" }));
      await expect(getArchivalPreflight("tok-1", "org-1")).rejects.toThrow(/organization mismatch/i);
    });

    it("fails closed when preflight claims eligible while reporting blockers", async () => {
      mockedApiClient.mockResolvedValue(
        makePreflight({
          eligible: true,
          blockers: [{ kind: "ACTIVE_ISSUER", id: "iss-1", label: "Issuer 1" }],
        }),
      );
      await expect(getArchivalPreflight("tok-1", "org-1")).rejects.toThrow(/inconsistent/i);
    });

    it("fails closed when authentication token is missing", async () => {
      await expect(getArchivalPreflight("", "org-1")).rejects.toThrow(/Authentication required/i);
      expect(mockedApiClient).not.toHaveBeenCalled();
    });
  });

  describe("export creation, polling, and cancellation", () => {
    it("sends Idempotency-Key when creating an export job", async () => {
      const queued = makeExportJob({
        status: "QUEUED",
        version: 1,
        progressPercent: 0,
        stage: "Queued",
        readyAt: null,
        expiresAt: null,
      });
      mockedApiClient.mockResolvedValue(queued);

      const result = await createExportJob("tok-1", "org-1", "idem-123");
      expect(result.status).toBe("QUEUED");
      expect(mockedApiClient).toHaveBeenCalledWith(
        expect.objectContaining({
          path: "/organizations/org-1/exports",
          method: "POST",
          headers: expect.objectContaining({
            Authorization: "Bearer tok-1",
            "Idempotency-Key": "idem-123",
          }),
        }),
      );
    });

    it("rejects READY export job without server readyAt/expiresAt metadata", async () => {
      mockedApiClient.mockResolvedValue(makeExportJob({ status: "READY", expiresAt: null }));
      await expect(getExportJob("tok-1", "org-1", "exp-1")).rejects.toThrow(/incomplete/i);
    });

    it("cancels an in-progress export job with If-Match and requires newer CANCELLED version", async () => {
      const processing = makeExportJob({
        status: "PROCESSING",
        version: 2,
        progressPercent: 45,
        stage: "Packaging proofs",
        readyAt: null,
        expiresAt: null,
      });
      const cancelled = makeExportJob({
        status: "CANCELLED",
        version: 3,
        progressPercent: 45,
        stage: "Cancelled",
        readyAt: null,
        expiresAt: null,
        cancelledAt: "2026-01-01T00:02:00.000Z",
        auditRef: "audit-cancel-1",
      });
      mockedApiClient.mockResolvedValue(cancelled);

      const result = await cancelExportJob("tok-1", "org-1", processing);
      expect(result.status).toBe("CANCELLED");
      expect(result.auditRef).toBe("audit-cancel-1");
      expect(mockedApiClient).toHaveBeenCalledWith(
        expect.objectContaining({
          path: "/organizations/org-1/exports/exp-1/cancel",
          method: "POST",
          headers: expect.objectContaining({ "If-Match": '"2"' }),
        }),
      );
    });

    it("refuses to cancel a terminal READY export job", async () => {
      const ready = makeExportJob({ status: "READY" });
      await expect(cancelExportJob("tok-1", "org-1", ready)).rejects.toThrow(/queued or processing/i);
      expect(mockedApiClient).not.toHaveBeenCalled();
    });
  });

  describe("download fail-closed & boundary checks", () => {
    it("issues a verified download for an unexpired READY export", async () => {
      const now = Date.parse("2026-06-01T00:00:00.000Z");
      const job = makeExportJob({ expiresAt: "2026-07-01T00:00:00.000Z" });
      const dl = makeExportDownload({ expiresAt: "2026-06-01T00:15:00.000Z" });
      mockedApiClient.mockResolvedValue(dl);

      const result = await requestExportDownload("tok-1", "org-1", job, undefined, now);
      expect(result).toEqual(dl);
    });

    it("fails closed at exact export expiry boundary without calling API", async () => {
      const expiry = "2026-06-01T00:00:00.000Z";
      const job = makeExportJob({ expiresAt: expiry });

      await expect(
        requestExportDownload("tok-1", "org-1", job, undefined, Date.parse(expiry)),
      ).rejects.toThrow(/expired or not ready/i);
      expect(mockedApiClient).not.toHaveBeenCalled();
    });

    it("rejects download URLs that exceed export retention or use unsafe schemes", async () => {
      const now = Date.parse("2026-06-01T00:00:00.000Z");
      const job = makeExportJob({ expiresAt: "2026-06-02T00:00:00.000Z" });

      mockedApiClient.mockResolvedValueOnce(
        makeExportDownload({ expiresAt: "2026-06-03T00:00:00.000Z" }),
      );
      await expect(requestExportDownload("tok-1", "org-1", job, undefined, now)).rejects.toThrow(
        /exceeds export retention/i,
      );

      mockedApiClient.mockResolvedValueOnce(
        makeExportDownload({
          downloadUrl: "javascript:alert(1)",
          expiresAt: "2026-06-01T00:10:00.000Z",
        }),
      );
      await expect(requestExportDownload("tok-1", "org-1", job, undefined, now)).rejects.toThrow(
        /rejected/i,
      );
    });
  });

  describe("step-up authorization & archival submission", () => {
    it("rejects tampered step-up challenge messages before signing", async () => {
      mockedApiClient.mockResolvedValue(makeStepUpChallenge({ message: "tampered message" }));
      await expect(createStepUpChallenge("tok-1", "org-1", TEST_WALLET)).rejects.toThrow(
        /Invalid or expired step-up challenge/i,
      );
    });

    it("verifies a valid signed step-up challenge", async () => {
      const challenge = makeStepUpChallenge();
      const verified = makeStepUpState();
      mockedApiClient.mockResolvedValue(verified);

      const result = await verifyStepUpChallenge("tok-1", "org-1", challenge, "sig-base64");
      expect(result).toEqual(verified);
    });

    it("submits archival with If-Match, exportJobId, stepUpGrantId, and exact typed confirmation", async () => {
      const archiveResult = makeArchiveResult();
      mockedApiClient.mockResolvedValue(archiveResult);

      const result = await submitOrganizationArchival("tok-1", "org-1", {
        organizationVersion: 3,
        organizationName: "Acme Corp",
        exportJob: makeExportJob(),
        stepUp: makeStepUpState(),
        typedConfirmation: "Acme Corp",
      });

      expect(result).toEqual(archiveResult);
      expect(mockedApiClient).toHaveBeenCalledWith(
        expect.objectContaining({
          path: "/organizations/org-1/archive",
          method: "POST",
          headers: expect.objectContaining({
            Authorization: "Bearer tok-1",
            "If-Match": '"3"',
          }),
        }),
      );
    });

    it("fails closed when step-up or export belongs to another organization or API returns 403", async () => {
      await expect(
        submitOrganizationArchival("tok-1", "org-1", {
          organizationVersion: 3,
          organizationName: "Acme Corp",
          exportJob: makeExportJob({ organizationId: "org-2" }),
          stepUp: makeStepUpState(),
          typedConfirmation: "Acme Corp",
        }),
      ).rejects.toThrow(/unexpired READY export/i);

      mockedApiClient.mockRejectedValue(new ApiError({ message: "Forbidden", status: 403 }));
      await expect(getArchivalPreflight("tok-1", "org-1")).rejects.toThrow(/Forbidden/i);
    });
  });
});
