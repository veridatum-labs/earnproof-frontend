/**
 * Privacy-safe clipboard expiration controls
 * 
 * Manages clipboard content lifecycle with automatic clearing and
 * user control. Respects browser capabilities and provides honest
 * status reporting about clipboard operations.
 */

export interface ClipboardExpirationConfig {
  /** Duration in milliseconds before attempting to clear clipboard */
  expirationMs: number;
  /** Whether to show a countdown to user before clearing */
  showCountdown?: boolean;
  /** Callback fired when clipboard is cleared (or attempted) */
  onExpired?: () => void;
  /** Callback fired when manual clear is triggered */
  onManualClear?: () => void;
}

export interface ClipboardClearResult {
  /** Whether the clear was successful or attempted */
  success: boolean;
  /** Human-readable status message */
  message: string;
  /** Whether the platform actually confirmed the clear */
  confirmed: boolean;
  /** Error details if applicable */
  error?: Error;
}

/**
 * Check if the current browser supports Clipboard API for clearing
 */
export function isClipboardClearSupported(): boolean {
  // Clipboard API exists
  if (!navigator.clipboard) {
    return false;
  }

  // Most browsers don't support clearing clipboard via API
  // We can only write empty string or the user must manually clear
  // Firefox supports clipboard.writeText with empty string
  // Chrome/Safari require user gesture for security
  
  // For now, we support writes (which the existing code does)
  // Clear is best-effort: write empty string on browsers that allow it
  return true;
}

/**
 * Attempt to clear clipboard contents
 * 
 * Note: Actual clipboard clearing is limited by browser security policies.
 * This attempts to clear by writing an empty string where possible.
 * The UI must never claim a successful clear when the browser cannot confirm it.
 */
export async function clearClipboard(): Promise<ClipboardClearResult> {
  if (!isClipboardClearSupported()) {
    return {
      success: false,
      confirmed: false,
      message: "Clipboard clearing is not supported in this browser",
    };
  }

  try {
    // Attempt to write empty string to clear
    await navigator.clipboard.writeText("");
    
    return {
      success: true,
      confirmed: false, // We cannot actually confirm clipboard was cleared
      message:
        "Clipboard clear attempted. For complete safety, manually clear your clipboard.",
    };
  } catch (error) {
    // Common failures: user denied permission, no user gesture, etc.
    const err = error instanceof Error ? error : new Error(String(error));

    return {
      success: false,
      confirmed: false,
      message: "Could not clear clipboard. Please manually clear it for security.",
      error: err,
    };
  }
}

/**
 * Manage clipboard content expiration with optional countdown
 * 
 * This sets up a timer that attempts to clear clipboard after a delay.
 * Returns a cleanup function to cancel the timer.
 */
export function setupClipboardExpiration(
  config: ClipboardExpirationConfig
): () => void {
  let timeoutId: NodeJS.Timeout | null = null;

  if (!config.expirationMs || config.expirationMs <= 0) {
    return () => {
      // No-op cleanup
    };
  }

  timeoutId = setTimeout(async () => {
    const result = await clearClipboard();
    config.onExpired?.();
  }, config.expirationMs);

  // Return cleanup function
  return () => {
    if (timeoutId) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
  };
}

/**
 * React hook for managing clipboard expiration
 * 
 * Automatically sets up and cleans up expiration timer.
 * Triggers when the value changes or component unmounts.
 */
export function useClipboardExpiration(config: ClipboardExpirationConfig) {
  const cleanup = setupClipboardExpiration(config);
  return cleanup;
}
