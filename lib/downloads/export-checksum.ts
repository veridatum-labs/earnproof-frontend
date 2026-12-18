/**
 * Downloadable export checksum verification (#441).
 *
 * Validates a server-published SHA-256 checksum while bytes arrive and
 * again on the assembled bytes before success is reported. A mismatch
 * blocks success. Export content is held only in memory for the duration
 * of the check: this module never uploads it, writes it to browser
 * storage, or puts it in a cache.
 *
 * Deterministic outcomes:
 * - malformed or unsupported server checksums fail closed before any
 *   bytes are consumed (`invalid-checksum` / `unsupported-algorithm`);
 * - browsers without SubtleCrypto report `browser-unsupported` rather
 *   than a false pass, and retrying cannot fix that;
 * - payloads over the byte bound stop at the exact boundary
 *   (`too-large`); exactly the bound is accepted;
 * - an aborted signal stops consumption (`aborted`);
 * - retry is offered only for mismatch/aborted/too-large outcomes below
 *   the attempt cap, never after a verified result.
 */

export const EXPORT_CHECKSUM_MAX_BYTES = 25 * 1024 * 1024;
export const EXPORT_CHECKSUM_MAX_ATTEMPTS = 3;

export type ParsedExportChecksum =
  | { ok: true; algorithm: "sha-256"; value: string }
  | { ok: false; code: "invalid-checksum" | "unsupported-algorithm" };

const HEX_SHA256 = /^[0-9a-f]{64}$/;

/**
 * Accepts `sha256=<hex>`, `SHA-256:<hex>`, `sha-256 <hex>`, or a bare
 * 64-character hex digest. Any other named algorithm is unsupported;
 * anything else is invalid. Case is normalized.
 */
export function parseServerChecksum(raw: string | null | undefined): ParsedExportChecksum {
  if (!raw || typeof raw !== "string") return { ok: false, code: "invalid-checksum" };
  const trimmed = raw.trim();
  const named = trimmed.match(/^([a-z0-9-]+)\s*[=: ]\s*(\S+)$/i);
  const algorithm = named ? named[1].toLowerCase() : "sha-256";
  const value = (named ? named[2] : trimmed).toLowerCase();
  if (algorithm !== "sha-256" && algorithm !== "sha256") {
    return { ok: false, code: "unsupported-algorithm" };
  }
  if (!HEX_SHA256.test(value)) return { ok: false, code: "invalid-checksum" };
  return { ok: true, algorithm: "sha-256", value };
}

export type ExportChecksumProgress = {
  receivedBytes: number;
  totalBytes: number | null;
  /** 0..100 when total is known, otherwise null. Monotonic non-decreasing. */
  percent: number | null;
};

export type ExportChecksumResult =
  | { status: "verified"; digest: string; receivedBytes: number }
  | { status: "mismatch"; digest: string; expectedDigest: string; receivedBytes: number }
  | { status: "invalid-checksum" | "unsupported-algorithm" | "browser-unsupported" }
  | { status: "too-large"; receivedBytes: number; maxBytes: number }
  | { status: "aborted"; receivedBytes: number };

export function isExportChecksumAvailable(): boolean {
  return typeof crypto !== "undefined" && Boolean(crypto.subtle?.digest);
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export type VerifyExportChecksumOptions = {
  serverChecksum: string;
  totalBytes?: number | null;
  maxBytes?: number;
  signal?: AbortSignal;
  onProgress?: (progress: ExportChecksumProgress) => void;
};

/**
 * Consumes `chunks` (the download stream), reporting progress as bytes
 * arrive, then verifies the assembled bytes against the server checksum.
 * Callers must treat only `verified` as success.
 */
export async function verifyExportChecksum(
  chunks: AsyncIterable<Uint8Array> | Iterable<Uint8Array>,
  options: VerifyExportChecksumOptions,
): Promise<ExportChecksumResult> {
  const parsed = parseServerChecksum(options.serverChecksum);
  if (!parsed.ok) return { status: parsed.code };
  if (!isExportChecksumAvailable()) return { status: "browser-unsupported" };

  const maxBytes = options.maxBytes ?? EXPORT_CHECKSUM_MAX_BYTES;
  const totalBytes =
    options.totalBytes !== undefined &&
    options.totalBytes !== null &&
    Number.isFinite(options.totalBytes) &&
    options.totalBytes >= 0
      ? Math.floor(options.totalBytes)
      : null;

  const parts: Uint8Array[] = [];
  let receivedBytes = 0;
  let lastPercent = 0;

  for await (const chunk of chunks as AsyncIterable<Uint8Array>) {
    if (options.signal?.aborted) return { status: "aborted", receivedBytes };
    receivedBytes += chunk.byteLength;
    if (receivedBytes > maxBytes) {
      return { status: "too-large", receivedBytes, maxBytes };
    }
    parts.push(chunk);
    const percent =
      totalBytes !== null && totalBytes > 0
        ? Math.min(100, Math.floor((receivedBytes / totalBytes) * 100))
        : totalBytes === 0
          ? 100
          : null;
    if (percent !== null) lastPercent = Math.max(lastPercent, percent);
    options.onProgress?.({
      receivedBytes,
      totalBytes,
      percent: percent === null ? null : lastPercent,
    });
  }
  if (options.signal?.aborted) return { status: "aborted", receivedBytes };

  const assembled = new Uint8Array(receivedBytes);
  let offset = 0;
  for (const part of parts) {
    assembled.set(part, offset);
    offset += part.byteLength;
  }
  const digest = toHex(await crypto.subtle.digest("SHA-256", assembled));
  // After-download re-check: the same normalized comparison gates success.
  if (digest !== parsed.value) {
    return {
      status: "mismatch",
      digest,
      expectedDigest: parsed.value,
      receivedBytes,
    };
  }
  return { status: "verified", digest, receivedBytes };
}

export type ExportChecksumRetryDecision =
  | { retryable: true; code: "retry-allowed" }
  | {
      retryable: false;
      code:
        | "already-verified"
        | "browser-unsupported"
        | "checksum-unusable"
        | "retry-exhausted";
    };

/** `attempt` is the attempt that just finished, starting at 1. */
export function evaluateExportChecksumRetry(
  result: ExportChecksumResult,
  attempt: number,
  maxAttempts: number = EXPORT_CHECKSUM_MAX_ATTEMPTS,
): ExportChecksumRetryDecision {
  if (result.status === "verified") return { retryable: false, code: "already-verified" };
  if (result.status === "browser-unsupported") {
    return { retryable: false, code: "browser-unsupported" };
  }
  if (result.status === "invalid-checksum" || result.status === "unsupported-algorithm") {
    return { retryable: false, code: "checksum-unusable" };
  }
  if (!Number.isInteger(attempt) || attempt < 1 || attempt >= maxAttempts) {
    return { retryable: false, code: "retry-exhausted" };
  }
  return { retryable: true, code: "retry-allowed" };
}
