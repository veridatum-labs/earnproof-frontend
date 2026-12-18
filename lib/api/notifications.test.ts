import { fetchDeliveryHistory, retryDelivery } from "./notifications";
import type { DeliveryHistory } from "./notifications";

describe("Notifications API", () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("fetchDeliveryHistory", () => {
    it("fetches delivery history successfully", async () => {
      const mockData: DeliveryHistory = {
        attempts: [
          {
            id: "attempt-1",
            timestamp: new Date().toISOString(),
            channel: "email",
            status: "delivered",
            reasonCode: "success",
            recipient: "user@example.com",
          },
        ],
        suppressed: false,
        fetched_at: new Date().toISOString(),
      };

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => mockData,
      });

      const result = await fetchDeliveryHistory();
      expect(result).toEqual(mockData);
    });

    it("throws on network error", async () => {
      (global.fetch as jest.Mock).mockRejectedValueOnce(
        new Error("Network error")
      );

      await expect(fetchDeliveryHistory()).rejects.toThrow("Network error");
    });

    it("throws on 401 Unauthorized", async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
      });

      await expect(fetchDeliveryHistory()).rejects.toThrow("Unauthorized");
    });

    it("throws on other HTTP errors", async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: "Internal Server Error",
      });

      await expect(fetchDeliveryHistory()).rejects.toThrow(
        "Failed to fetch delivery history"
      );
    });
  });

  describe("retryDelivery", () => {
    it("retries delivery successfully", async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
      });

      await retryDelivery({
        attemptId: "attempt-1",
        idempotencyKey: "idempotency-123",
      });

      expect(global.fetch).toHaveBeenCalledWith("/api/notifications/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          attemptId: "attempt-1",
          idempotencyKey: "idempotency-123",
        }),
      });
    });

    it("throws on 401 Unauthorized", async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
      });

      await expect(
        retryDelivery({
          attemptId: "attempt-1",
          idempotencyKey: "idempotency-123",
        })
      ).rejects.toThrow("Unauthorized");
    });

    it("throws on 409 Conflict (already retrying)", async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 409,
        statusText: "Conflict",
      });

      await expect(
        retryDelivery({
          attemptId: "attempt-1",
          idempotencyKey: "idempotency-123",
        })
      ).rejects.toThrow("Retry already in progress");
    });

    it("throws on other HTTP errors", async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: "Internal Server Error",
      });

      await expect(
        retryDelivery({
          attemptId: "attempt-1",
          idempotencyKey: "idempotency-123",
        })
      ).rejects.toThrow("Retry failed");
    });
  });
});
