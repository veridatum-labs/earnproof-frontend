import {
  fetchProvisioningStatus,
  triggerResync,
} from "./provisioning";
import type { ProvisioningResponse } from "./provisioning";

describe("Provisioning API", () => {
  const mockStatus: ProvisioningResponse = {
    status: {
      health: "healthy",
      sync_state: "idle",
      last_sync: new Date().toISOString(),
      outcomes: {
        created: 5,
        updated: 3,
        deleted: 1,
        unchanged: 42,
      },
      conflicts: [],
      quarantine: [],
    },
    fetched_at: new Date().toISOString(),
  };

  beforeEach(() => {
    global.fetch = jest.fn();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("fetchProvisioningStatus", () => {
    it("fetches status successfully", async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => mockStatus,
      });

      const result = await fetchProvisioningStatus();
      expect(result).toEqual(mockStatus);
      expect(global.fetch).toHaveBeenCalledWith("/api/provisioning/status");
    });

    it("throws on 401 Unauthorized", async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
      });

      await expect(fetchProvisioningStatus()).rejects.toThrow("Unauthorized");
    });

    it("throws on other HTTP errors", async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: "Internal Server Error",
      });

      await expect(fetchProvisioningStatus()).rejects.toThrow(
        "Failed to fetch provisioning status"
      );
    });
  });

  describe("triggerResync", () => {
    it("triggers resync successfully", async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => mockStatus,
      });

      const result = await triggerResync({ idempotencyKey: "test-key" });
      expect(result).toEqual(mockStatus);
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/provisioning/resync",
        expect.objectContaining({
          method: "POST",
          headers: { "Content-Type": "application/json" },
        })
      );
    });

    it("throws on 401 Unauthorized", async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
      });

      await expect(
        triggerResync({ idempotencyKey: "test-key" })
      ).rejects.toThrow("Admin access required");
    });

    it("throws on 403 Forbidden", async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 403,
        statusText: "Forbidden",
      });

      await expect(
        triggerResync({ idempotencyKey: "test-key" })
      ).rejects.toThrow("Insufficient permissions");
    });

    it("throws on 409 Conflict (already syncing)", async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 409,
        statusText: "Conflict",
      });

      await expect(
        triggerResync({ idempotencyKey: "test-key" })
      ).rejects.toThrow("Sync already in progress");
    });

    it("includes idempotency key in request", async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => mockStatus,
      });

      await triggerResync({ idempotencyKey: "my-idempotency-key" });

      const callArgs = (global.fetch as jest.Mock).mock.calls[0];
      const body = JSON.parse(callArgs[1].body);
      expect(body.idempotencyKey).toBe("my-idempotency-key");
    });
  });
});
