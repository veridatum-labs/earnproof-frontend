import { apiClient } from "@/lib/api/client";
import { ApiError } from "@/lib/errors";
import {
  cancelRenewalIntent,
  completeRenewalIntent,
  createRenewalIntent,
  DuplicateSuccessorError,
  getProofLineage,
  RenewalCycleError,
} from "../store";
import {
  makeLineageNode,
  makeLineageRecord,
  makeRenewalIntent,
  TEST_TENANT_ID,
} from "@/tests/fixtures/proof-renewal-api";

jest.mock("@/lib/api/client", () => ({
  ...jest.requireActual("@/lib/api/client"),
  apiClient: jest.fn(),
}));

const mockedApiClient = apiClient as jest.MockedFunction<typeof apiClient>;

describe("proof-renewal server API store", () => {
  beforeEach(() => {
    mockedApiClient.mockReset();
    window.localStorage.clear();
  });

  describe("lineage lookup & tenant/network isolation", () => {
    it("fetches server lineage with tenant and network scope and ignores legacy localStorage", async () => {
      window.localStorage.setItem(
        "earnproof.proof-renewals.tenant-1",
        JSON.stringify([{ id: "local-1", predecessorId: "proof-1", successorId: "proof-99", createdAt: "2026-01-01T00:00:00.000Z" }]),
      );

      const lineage = makeLineageRecord();
      mockedApiClient.mockResolvedValue(lineage);

      const result = await getProofLineage(TEST_TENANT_ID, "proof-1", { token: "tok-1" });
      expect(result).toEqual(lineage);
      expect(result.successor).toBeNull();
      expect(mockedApiClient).toHaveBeenCalledWith(
        expect.objectContaining({
          path: "/proofs/proof-1/lineage?tenantId=tenant-1&network=testnet",
          method: "GET",
          skipCoalescing: true,
          headers: expect.objectContaining({
            Authorization: "Bearer tok-1",
            "X-Tenant-Id": TEST_TENANT_ID,
          }),
        }),
      );
    });

    it("rejects cross-tenant, cross-network, and mutable predecessor lineage responses", async () => {
      mockedApiClient.mockResolvedValueOnce(makeLineageRecord({ tenantId: "tenant-other" }));
      await expect(getProofLineage(TEST_TENANT_ID, "proof-1", { token: "tok-1" })).rejects.toThrow(
        /scope mismatch/i,
      );

      mockedApiClient.mockResolvedValueOnce(makeLineageRecord({ network: "public" }));
      await expect(getProofLineage(TEST_TENANT_ID, "proof-1", { token: "tok-1" })).rejects.toThrow(
        /scope mismatch/i,
      );

      mockedApiClient.mockResolvedValueOnce(
        makeLineageRecord({
          predecessor: makeLineageNode({ proofId: "proof-0", immutable: false }),
        }),
      );
      await expect(getProofLineage(TEST_TENANT_ID, "proof-1", { token: "tok-1" })).rejects.toThrow(
        /immutable/i,
      );
    });

    it("rejects self-supersession and two-node cycles in lineage responses", async () => {
      mockedApiClient.mockResolvedValueOnce(
        makeLineageRecord({
          successor: makeLineageNode({ proofId: "proof-1" }),
        }),
      );
      await expect(getProofLineage(TEST_TENANT_ID, "proof-1", { token: "tok-1" })).rejects.toThrow(
        RenewalCycleError,
      );

      mockedApiClient.mockResolvedValueOnce(
        makeLineageRecord({
          predecessor: makeLineageNode({ proofId: "proof-2", immutable: true }),
          successor: makeLineageNode({ proofId: "proof-2" }),
        }),
      );
      await expect(getProofLineage(TEST_TENANT_ID, "proof-1", { token: "tok-1" })).rejects.toThrow(
        RenewalCycleError,
      );
    });

    it("fails closed when authentication token or tenant is missing", async () => {
      await expect(getProofLineage(TEST_TENANT_ID, "proof-1")).rejects.toThrow(/Authentication required/i);
      await expect(getProofLineage("", "proof-1", { token: "tok-1" })).rejects.toThrow(/tenant scope/i);
      expect(mockedApiClient).not.toHaveBeenCalled();
    });
  });

  describe("intent creation, completion, and cancellation", () => {
    it("creates a renewal intent with Idempotency-Key", async () => {
      const intent = makeRenewalIntent();
      mockedApiClient.mockResolvedValue(intent);

      const result = await createRenewalIntent(
        TEST_TENANT_ID,
        "proof-1",
        "MINIMUM_INCOME",
        "idem-intent-1",
        { token: "tok-1" },
      );
      expect(result).toEqual(intent);
      expect(mockedApiClient).toHaveBeenCalledWith(
        expect.objectContaining({
          path: "/proofs/proof-1/renewals",
          method: "POST",
          headers: expect.objectContaining({
            "Idempotency-Key": "idem-intent-1",
            "X-Tenant-Id": TEST_TENANT_ID,
          }),
        }),
      );
    });

    it("maps 409 already-renewed conflict to DuplicateSuccessorError", async () => {
      mockedApiClient.mockRejectedValue(
        new ApiError({ message: "Proof already renewed", status: 409 }),
      );
      await expect(
        createRenewalIntent(TEST_TENANT_ID, "proof-1", "MINIMUM_INCOME", "idem-1", { token: "tok-1" }),
      ).rejects.toThrow(DuplicateSuccessorError);
    });

    it("completes an active renewal intent with If-Match and Idempotency-Key", async () => {
      const intent = makeRenewalIntent({ version: 2 });
      const confirmed = makeLineageRecord({
        version: 3,
        successor: makeLineageNode({ proofId: "proof-2" }),
      });
      mockedApiClient.mockResolvedValue(confirmed);

      const result = await completeRenewalIntent(
        TEST_TENANT_ID,
        intent,
        { id: "proof-2", type: "MINIMUM_INCOME" },
        "idem-complete-1",
        { token: "tok-1" },
      );

      expect(result).toEqual(confirmed);
      expect(mockedApiClient).toHaveBeenCalledWith(
        expect.objectContaining({
          path: "/proofs/proof-1/renewals/intent-1/complete",
          method: "POST",
          headers: expect.objectContaining({
            "If-Match": '"2"',
            "Idempotency-Key": "idem-complete-1",
          }),
        }),
      );
    });

    it("fails closed at exact intent expiry boundary before calling complete", async () => {
      const expiry = "2026-06-01T00:00:00.000Z";
      const intent = makeRenewalIntent({ expiresAt: expiry });

      await expect(
        completeRenewalIntent(
          TEST_TENANT_ID,
          intent,
          { id: "proof-2", type: "MINIMUM_INCOME" },
          "idem-complete-1",
          { token: "tok-1", now: Date.parse(expiry) },
        ),
      ).rejects.toThrow(/expired or no longer open/i);
      expect(mockedApiClient).not.toHaveBeenCalled();
    });

    it("cancels an open renewal intent with If-Match and requires newer CANCELLED version", async () => {
      const intent = makeRenewalIntent({ version: 1 });
      const cancelled = makeRenewalIntent({
        status: "CANCELLED",
        version: 2,
        cancelledAt: "2026-01-01T00:05:00.000Z",
      });
      mockedApiClient.mockResolvedValue(cancelled);

      const result = await cancelRenewalIntent(TEST_TENANT_ID, intent, { token: "tok-1" });
      expect(result.status).toBe("CANCELLED");
      expect(mockedApiClient).toHaveBeenCalledWith(
        expect.objectContaining({
          path: "/proofs/proof-1/renewals/intent-1/cancel",
          method: "POST",
          headers: expect.objectContaining({ "If-Match": '"1"' }),
        }),
      );
    });
  });
});
