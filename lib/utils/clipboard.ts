/**
 * Clipboard utilities for copying canonical, non-locale-dependent values.
 *
 * These utilities explicitly format values for copy (UTC timestamps with
 * timezone info, decimal amounts with asset and network context) so users
 * get deterministic, unambiguous data regardless of their locale preference
 * or display timezone.
 */

/** Result of a clipboard operation. */
export type CopyResult =
  | { ok: true }
  | { ok: false; reason: "unsupported" | "denied" | "unknown" };

/**
 * Copies a string to the clipboard using the Clipboard API.
 *
 * Returns `{ ok: true }` on success. On failure, returns a reason:
 * - `unsupported`: The Clipboard API is not available (not HTTPS, not a
 *   secure context, old browser).
 * - `denied`: The user denied clipboard permission.
 * - `unknown`: An unexpected error occurred.
 *
 * This is defensive: errors are caught and reported rather than thrown,
 * so a clipboard failure does not crash the page.
 */
export async function copyToClipboard(text: string): Promise<CopyResult> {
  if (!navigator.clipboard) {
    return { ok: false, reason: "unsupported" };
  }

  try {
    await navigator.clipboard.writeText(text);
    return { ok: true };
  } catch (error) {
    // AbortError / NotAllowedError: user denied permission or the write was aborted
    if (error instanceof DOMException && error.name === "NotAllowedError") {
      return { ok: false, reason: "denied" };
    }
    // Any other error
    return { ok: false, reason: "unknown" };
  }
}

/**
 * Formats a Date as a canonical ISO 8601 UTC timestamp for copying.
 *
 * Returns the value in `2026-08-28T14:37:52.000Z` format, with explicit
 * UTC designation. This is unambiguous and not locale-dependent.
 *
 * Returns the value as-is if it is not a valid date.
 */
export function formatCanonicalUtcTimestamp(value: Date | string | number | null | undefined): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isNaN(date.getTime())) {
    return date.toISOString();
  }
  return "";
}

/**
 * Formats a Stellar amount in stroops (BigInt) as a canonical decimal string
 * for copying, with explicit asset and network context.
 *
 * Example output: `1.2345678 XLM:native (Stellar Mainnet)`
 *
 * The format includes:
 * - Decimal amount with full precision (never rounded)
 * - Asset code (e.g. "XLM", "USDC")
 * - Explicit asset type ("native" or issuer-based)
 * - Network name (e.g. "Stellar Mainnet", "Stellar Testnet")
 *
 * This is deterministic and not locale-dependent.
 */
export function formatCanonicalAmount(
  stroops: bigint,
  assetCode: string,
  assetIssuer: string | null,
  network: "mainnet" | "testnet" | "futurenet" = "mainnet",
): string {
  const SCALE = 10n ** 7n;
  const negative = stroops < 0n;
  const magnitude = negative ? -stroops : stroops;

  const whole = magnitude / SCALE;
  const fraction = magnitude % SCALE;

  let fractionDigits = fraction.toString().padStart(7, "0");
  // Remove trailing zeros to avoid "1.0000000" for round amounts
  while (fractionDigits.endsWith("0")) {
    fractionDigits = fractionDigits.slice(0, -1);
  }

  const sign = negative ? "-" : "";
  const amount = fractionDigits.length > 0 ? `${sign}${whole}.${fractionDigits}` : `${sign}${whole}`;

  const assetLabel = assetIssuer === null ? `${assetCode}:native` : `${assetCode}:${assetIssuer}`;
  const networkLabel =
    network === "testnet" ? "Stellar Testnet" : network === "futurenet" ? "Stellar Futurenet" : "Stellar Mainnet";

  return `${amount} ${assetLabel} (${networkLabel})`;
}
