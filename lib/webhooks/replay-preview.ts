/**
 * Webhook retry replay preview (#424).
 *
 * Builds a deterministic, side-effect-free preview of how a failed webhook
 * delivery would be reconstructed, signed, routed, and classified BEFORE an
 * authorized replay is requested. This module never imports the webhook API
 * client and never performs I/O, so previewing cannot enqueue or deliver a
 * webhook.
 *
 * Secrets and full private payloads are never included in the preview: only a
 * redacted endpoint origin, the top-level payload field names, and a byte
 * count are exposed. Classification is derived solely from the stored
 * delivery metadata and the current time.
 */

export const MAX_REPLAY_ATTEMPTS = 5;
export const REPLAY_ROLES = ["DEVELOPER", "ADMIN"] as const;

export type WebhookDeliveryStatus = "PENDING" | "SUCCESS" | "FAILED" | "RETRYING";

export type ReplayPreviewInput = {
  delivery: {
    id: string;
    webhookId: string;
    eventType: string;
    /** Stored delivery status. Only FAILED and RETRYING deliveries are replayable. */
    status: WebhookDeliveryStatus | string;
    attemptCount: number;
    createdAt: string;
    /** Last failure time, when present. */
    failedAt?: string | null;
    /** Stable failure code (e.g. `timeout`, `http_503`). Never free-form secrets. */
    failureCode?: string | null;
    /** Upstream HTTP status code, when one was received. */
    responseStatusCode?: number | null;
  };
  webhook: {
    id: string;
    /** Full endpoint URL as stored. Reduced to an origin for display. */
    url: string;
    status: "ACTIVE" | "DISABLED" | string;
    events: string[];
  };
  /** Untrusted stored payload. Only shape metadata is read, never values. */
  payload?: unknown;
  /** Whether a signing secret is available to the server for this webhook. */
  signingSecretAvailable: boolean;
  /** Role of the signed-in actor requesting the preview. */
  actorRole: string | null;
  /** Preview time; defaults to now. */
  now?: Date;
};

export type ReplayClassification =
  | "retryable"
  | "terminal"
  | "blocked"
  | "already-delivered";

export type ReplayBlocker =
  | "not_failed"
  | "already_succeeded"
  | "max_attempts_reached"
  | "webhook_disabled"
  | "event_not_subscribed"
  | "signing_secret_unavailable"
  | "webhook_mismatch"
  | "invalid_failure_time"
  | "future_failure_time";

export type PayloadShape = {
  kind: "object" | "array" | "string" | "number" | "boolean" | "null" | "other" | "omitted";
  fieldNames: string[];
  fieldCount: number;
  byteLength: number;
};

export type ReplayPreview = {
  deliveryId: string;
  webhookId: string;
  eventType: string;
  /** Redacted route: scheme + host only; userinfo, path, query and fragment are dropped. */
  route: {
    scheme: string | null;
    host: string | null;
    display: string;
  };
  reconstruction: {
    deliveryId: string;
    eventType: string;
    payload: PayloadShape;
    /** Always hidden; the preview states the policy rather than the value. */
    payloadHidden: true;
    attemptNumber: number;
  };
  signing: {
    scheme: "HMAC-SHA256";
    header: "X-Webhook-Signature";
    secretReference: "stored-signing-secret";
    secretHidden: true;
    secretAvailable: boolean;
  };
  classification: ReplayClassification;
  classificationReason: string;
  blockers: ReplayBlocker[];
  /** True when there are no blockers and the actor holds DEVELOPER or ADMIN. */
  authorized: boolean;
  /** True when an authorized replay request could be made from this preview. */
  canRequestReplay: boolean;
  warnings: string[];
  previewedAt: string;
};

const PAYLOAD_FIELD_LIMIT = 25;
const PAYLOAD_FIELD_NAME_LIMIT = 64;

function redactRoute(url: string): ReplayPreview["route"] {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { scheme: null, host: null, display: "Unrecognised endpoint" };
    }
    const scheme = parsed.protocol.replace(/:$/, "");
    const host = parsed.hostname.toLowerCase();
    return { scheme, host, display: `${scheme}://${host}` };
  } catch {
    return { scheme: null, host: null, display: "Unrecognised endpoint" };
  }
}

function describePayload(payload: unknown): PayloadShape {
  if (payload === undefined) {
    return { kind: "omitted", fieldNames: [], fieldCount: 0, byteLength: 0 };
  }
  if (payload === null) {
    return { kind: "null", fieldNames: [], fieldCount: 0, byteLength: 4 };
  }
  if (Array.isArray(payload)) {
    return {
      kind: "array",
      fieldNames: [],
      fieldCount: payload.length,
      byteLength: safeByteLength(payload),
    };
  }
  if (typeof payload === "object") {
    const keys = Object.keys(payload as Record<string, unknown>);
    return {
      kind: "object",
      fieldNames: keys
        .filter((key) => key.length > 0 && key.length <= PAYLOAD_FIELD_NAME_LIMIT)
        .slice(0, PAYLOAD_FIELD_LIMIT),
      fieldCount: keys.length,
      byteLength: safeByteLength(payload),
    };
  }
  return {
    kind:
      typeof payload === "string"
        ? "string"
        : typeof payload === "number"
          ? "number"
          : typeof payload === "boolean"
            ? "boolean"
            : "other",
    fieldNames: [],
    fieldCount: 0,
    byteLength: safeByteLength(payload),
  };
}

function safeByteLength(value: unknown): number {
  try {
    const serialized = JSON.stringify(value);
    return serialized === undefined ? 0 : serialized.length;
  } catch {
    return 0;
  }
}

function classifyFailure(
  delivery: ReplayPreviewInput["delivery"],
): { classification: ReplayClassification; reason: string } {
  const failureCode = (delivery.failureCode ?? "").trim().toLowerCase();
  const status = delivery.responseStatusCode ?? null;
  if (failureCode.includes("timeout") || failureCode === "etimedout") {
    return { classification: "retryable", reason: "The previous attempt timed out; a replay is retryable." };
  }
  if (failureCode.includes("network") || failureCode.includes("econn") || failureCode === "unreachable") {
    return { classification: "retryable", reason: "The previous attempt could not reach the endpoint; a replay is retryable." };
  }
  if (status !== null) {
    if (status >= 500) {
      return { classification: "retryable", reason: `The endpoint returned ${status}; a replay is retryable.` };
    }
    if (status >= 400) {
      return { classification: "terminal", reason: `The endpoint returned ${status}; a replay would likely fail again.` };
    }
    if (status >= 200 && status < 300) {
      return { classification: "already-delivered", reason: "The endpoint already accepted the previous attempt." };
    }
  }
  if (failureCode.includes("signature") || failureCode.includes("invalid")) {
    return { classification: "terminal", reason: "The failure is configuration-related and must be fixed before replaying." };
  }
  return { classification: "retryable", reason: "The stored delivery failed without a terminal classification; a replay is retryable." };
}

function isFreshIso(value: string | null | undefined): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

/**
 * Build a deterministic replay preview. Pure: never performs network or
 * storage I/O and never reads values from the payload.
 */
export function buildWebhookReplayPreview(input: ReplayPreviewInput): ReplayPreview {
  const now = input.now ?? new Date();
  const { delivery, webhook } = input;
  const blockers: ReplayBlocker[] = [];
  const warnings: string[] = [];

  const attempts = Number.isFinite(delivery.attemptCount) && delivery.attemptCount > 0
    ? Math.floor(delivery.attemptCount)
    : 0;
  const attemptNumber = attempts + 1;
  if (attempts >= MAX_REPLAY_ATTEMPTS) blockers.push("max_attempts_reached");

  const status = String(delivery.status).toUpperCase();
  if (status === "SUCCESS") blockers.push("already_succeeded");
  else if (status !== "FAILED" && status !== "RETRYING") blockers.push("not_failed");

  if (String(webhook.status).toUpperCase() !== "ACTIVE") blockers.push("webhook_disabled");
  if (delivery.webhookId !== webhook.id) blockers.push("webhook_mismatch");
  if (!Array.isArray(webhook.events) || !webhook.events.includes(delivery.eventType)) {
    blockers.push("event_not_subscribed");
  }
  if (!input.signingSecretAvailable) blockers.push("signing_secret_unavailable");

  if (delivery.failedAt) {
    if (!isFreshIso(delivery.failedAt)) {
      blockers.push("invalid_failure_time");
    } else if (Date.parse(delivery.failedAt) > now.getTime()) {
      blockers.push("future_failure_time");
    }
  }

  const route = redactRoute(webhook.url);
  if (!route.host) {
    warnings.push("The endpoint origin could not be determined; routing must be verified before replay.");
  }

  const failure = classifyFailure(delivery);
  const hasBlockers = blockers.length > 0;
  const classification: ReplayClassification = hasBlockers ? "blocked" : failure.classification;
  const classificationReason = hasBlockers
    ? "One or more replay blockers must be resolved before this delivery can be replayed."
    : failure.reason;

  const authorized = REPLAY_ROLES.includes(input.actorRole as (typeof REPLAY_ROLES)[number]);
  if (!authorized) {
    warnings.push("Your role cannot request a webhook replay. Only DEVELOPER or ADMIN members may do so.");
  }
  if (route.host === null) {
    warnings.push("Endpoint credentials and internal topology are never shown in this preview.");
  }

  return {
    deliveryId: delivery.id,
    webhookId: webhook.id,
    eventType: delivery.eventType,
    route,
    reconstruction: {
      deliveryId: delivery.id,
      eventType: delivery.eventType,
      payload: describePayload(input.payload),
      payloadHidden: true,
      attemptNumber,
    },
    signing: {
      scheme: "HMAC-SHA256",
      header: "X-Webhook-Signature",
      secretReference: "stored-signing-secret",
      secretHidden: true,
      secretAvailable: input.signingSecretAvailable,
    },
    classification,
    classificationReason,
    blockers,
    authorized,
    canRequestReplay: authorized && !hasBlockers,
    warnings,
    previewedAt: now.toISOString(),
  };
}

const BLOCKER_LABELS: Record<ReplayBlocker, string> = {
  not_failed: "Only failed or retrying deliveries can be replayed.",
  already_succeeded: "This delivery already succeeded.",
  max_attempts_reached: `The delivery has reached the ${MAX_REPLAY_ATTEMPTS}-attempt replay limit.`,
  webhook_disabled: "The target webhook is disabled.",
  event_not_subscribed: "The webhook is not subscribed to this event type.",
  signing_secret_unavailable: "No active signing secret is available for this webhook.",
  webhook_mismatch: "The delivery does not belong to the selected webhook.",
  invalid_failure_time: "The stored failure time is not a valid timestamp.",
  future_failure_time: "The stored failure time is in the future.",
};

export function describeReplayBlocker(blocker: ReplayBlocker): string {
  return BLOCKER_LABELS[blocker];
}
