import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  MAX_REPLAY_ATTEMPTS,
  buildWebhookReplayPreview,
  describeReplayBlocker,
  type ReplayPreviewInput,
} from "../replay-preview";

const NOW = new Date("2026-12-18T12:00:00.000Z");

function input(overrides: Partial<ReplayPreviewInput> = {}): ReplayPreviewInput {
  return {
    delivery: {
      id: "dlv_123",
      webhookId: "wh_1",
      eventType: "proof.verified",
      status: "FAILED",
      attemptCount: 1,
      createdAt: "2026-12-18T11:55:00.000Z",
      failedAt: "2026-12-18T11:56:00.000Z",
      failureCode: "timeout",
      responseStatusCode: null,
      ...(overrides.delivery ?? {}),
    },
    webhook: {
      id: "wh_1",
      url: "https://user:supersecret@hooks.example.test:8443/private/path?token=abc#frag",
      status: "ACTIVE",
      events: ["proof.verified"],
      ...(overrides.webhook ?? {}),
    },
    payload: {
      proofId: "proof_1",
      amount: "PRIVATE_AMOUNT_999",
      claimValues: { income: "PRIVATE_CLAIM_VALUE" },
    },
    signingSecretAvailable: true,
    actorRole: "DEVELOPER",
    now: NOW,
    ...overrides,
  };
}

describe("buildWebhookReplayPreview (#424)", () => {
  it("previews reconstruction, signing, routing and classification", () => {
    const preview = buildWebhookReplayPreview(input());
    expect(preview.classification).toBe("retryable");
    expect(preview.blockers).toEqual([]);
    expect(preview.canRequestReplay).toBe(true);
    expect(preview.reconstruction.attemptNumber).toBe(2);
    expect(preview.reconstruction.payload).toMatchObject({
      kind: "object",
      fieldNames: ["proofId", "amount", "claimValues"],
      fieldCount: 3,
    });
    expect(preview.signing).toMatchObject({
      scheme: "HMAC-SHA256",
      header: "X-Webhook-Signature",
      secretHidden: true,
      secretAvailable: true,
    });
    expect(preview.route).toEqual({
      scheme: "https",
      host: "hooks.example.test",
      display: "https://hooks.example.test",
    });
    expect(preview.previewedAt).toBe(NOW.toISOString());
  });

  it("never includes secrets, credentials, paths or payload values", () => {
    const preview = buildWebhookReplayPreview(input());
    const serialized = JSON.stringify(preview);
    for (const secret of [
      "supersecret",
      "token=abc",
      "/private/path",
      "PRIVATE_AMOUNT_999",
      "PRIVATE_CLAIM_VALUE",
      "#frag",
      ":8443",
    ]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it("does not echo payload values for primitive or array payloads", () => {
    expect(describeReplayBlocker("webhook_disabled")).toMatch(/disabled/);
    const topSecret = "TOP_SECRET_PRIMITIVE_PAYLOAD_STRING";
    const preview = buildWebhookReplayPreview(input({ payload: topSecret }));
    expect(preview.reconstruction.payload).toMatchObject({ kind: "string", fieldNames: [] });
    expect(JSON.stringify(preview)).not.toContain(topSecret);
    const arrayPreview = buildWebhookReplayPreview(input({ payload: [topSecret, topSecret] }));
    expect(arrayPreview.reconstruction.payload).toMatchObject({ kind: "array", fieldCount: 2 });
    expect(JSON.stringify(arrayPreview)).not.toContain(topSecret);
    expect(buildWebhookReplayPreview(input({ payload: undefined })).reconstruction.payload.kind).toBe("omitted");
  });

  it("classifies stored failure metadata deterministically", () => {
    const cases: Array<[Partial<ReplayPreviewInput["delivery"]>, string]> = [
      [{ failureCode: "timeout" }, "retryable"],
      [{ failureCode: "network_error" }, "retryable"],
      [{ failureCode: null, responseStatusCode: 503 }, "retryable"],
      [{ failureCode: null, responseStatusCode: 400 }, "terminal"],
      [{ failureCode: null, responseStatusCode: 200 }, "already-delivered"],
      [{ failureCode: "invalid_signature" }, "terminal"],
    ];
    for (const [delivery, expected] of cases) {
      expect(buildWebhookReplayPreview(input({ delivery: { ...input().delivery, ...delivery } })).classification).toBe(expected);
    }
  });

  it("allows retrying a RETRYING delivery and blocks non-failed deliveries", () => {
    const retrying = buildWebhookReplayPreview(input({ delivery: { ...input().delivery, status: "RETRYING" } }));
    expect(retrying.canRequestReplay).toBe(true);
    const pending = buildWebhookReplayPreview(input({ delivery: { ...input().delivery, status: "PENDING" } }));
    expect(pending.blockers).toContain("not_failed");
    expect(pending.classification).toBe("blocked");
    expect(pending.canRequestReplay).toBe(false);
    const success = buildWebhookReplayPreview(input({ delivery: { ...input().delivery, status: "SUCCESS" } }));
    expect(success.blockers).toContain("already_succeeded");
  });

  it("enforces the exact attempt boundary", () => {
    const below = buildWebhookReplayPreview(input({ delivery: { ...input().delivery, attemptCount: MAX_REPLAY_ATTEMPTS - 1 } }));
    expect(below.blockers).not.toContain("max_attempts_reached");
    expect(below.reconstruction.attemptNumber).toBe(MAX_REPLAY_ATTEMPTS);
    const atLimit = buildWebhookReplayPreview(input({ delivery: { ...input().delivery, attemptCount: MAX_REPLAY_ATTEMPTS } }));
    expect(atLimit.blockers).toContain("max_attempts_reached");
    expect(atLimit.canRequestReplay).toBe(false);
    const above = buildWebhookReplayPreview(input({ delivery: { ...input().delivery, attemptCount: MAX_REPLAY_ATTEMPTS + 3 } }));
    expect(above.blockers).toContain("max_attempts_reached");
  });

  it("blocks disabled webhooks, missing signing secrets, mismatches and unsubscribed events", () => {
    const disabled = buildWebhookReplayPreview(input({ webhook: { ...input().webhook, status: "DISABLED" } }));
    expect(disabled.blockers).toContain("webhook_disabled");
    const noSecret = buildWebhookReplayPreview(input({ signingSecretAvailable: false }));
    expect(noSecret.blockers).toContain("signing_secret_unavailable");
    expect(noSecret.signing.secretAvailable).toBe(false);
    const mismatch = buildWebhookReplayPreview(input({ delivery: { ...input().delivery, webhookId: "wh_other" } }));
    expect(mismatch.blockers).toContain("webhook_mismatch");
    const unsubscribed = buildWebhookReplayPreview(input({ webhook: { ...input().webhook, events: ["proof.created"] } }));
    expect(unsubscribed.blockers).toContain("event_not_subscribed");
  });

  it("rejects invalid and future failure timestamps", () => {
    const invalid = buildWebhookReplayPreview(input({ delivery: { ...input().delivery, failedAt: "not-a-date" } }));
    expect(invalid.blockers).toContain("invalid_failure_time");
    const future = buildWebhookReplayPreview(input({ delivery: { ...input().delivery, failedAt: "2026-12-18T12:00:00.001Z" } }));
    expect(future.blockers).toContain("future_failure_time");
    const exactNow = buildWebhookReplayPreview(input({ delivery: { ...input().delivery, failedAt: NOW.toISOString() } }));
    expect(exactNow.blockers).not.toContain("future_failure_time");
  });

  it("requires an authorized role without affecting the preview evidence", () => {
    for (const role of ["DEVELOPER", "ADMIN"]) {
      const preview = buildWebhookReplayPreview(input({ actorRole: role }));
      expect(preview.authorized).toBe(true);
      expect(preview.canRequestReplay).toBe(true);
    }
    for (const role of ["VIEWER", "ISSUER", null, ""]) {
      const preview = buildWebhookReplayPreview(input({ actorRole: role }));
      expect(preview.authorized).toBe(false);
      expect(preview.canRequestReplay).toBe(false);
      expect(preview.route.host).toBe("hooks.example.test");
    }
  });

  it("rejects non-http endpoint schemes and never leaks query secrets", () => {
    const javascript = buildWebhookReplayPreview(input({ webhook: { ...input().webhook, url: "javascript:alert(document.cookie)" } }));
    expect(javascript.route).toEqual({ scheme: null, host: null, display: "Unrecognised endpoint" });
    expect(JSON.stringify(javascript)).not.toContain("document.cookie");
    const malformed = buildWebhookReplayPreview(input({ webhook: { ...input().webhook, url: "not a url token=secret" } }));
    expect(malformed.route.host).toBeNull();
    expect(JSON.stringify(malformed)).not.toContain("token=secret");
  });

  it("is side-effect free: the preview module never imports the API client or calls fetch", () => {
    const source = readFileSync(join(__dirname, "..", "replay-preview.ts"), "utf8");
    expect(source).not.toMatch(/lib\/api\/webhooks|replayWebhookDelivery/);
    expect(source).not.toMatch(/\bfetch\s*\(/);
  });
});
