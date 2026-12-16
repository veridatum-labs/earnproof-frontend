/**
 * Privacy-safe clipboard management utilities
 * 
 * Provides expiration controls, sensitivity tracking, and honest
 * status reporting for clipboard operations.
 */

export {
  type ClipboardExpirationConfig,
  type ClipboardClearResult,
  isClipboardClearSupported,
  clearClipboard,
  setupClipboardExpiration,
  useClipboardExpiration,
} from "./expiration-timer";

export {
  CopySensitivity,
  type CopyOperation,
  getRecommendedExpiration,
  getExpirationText,
  getSecurityWarning,
} from "./copy-sensitivity";

export {
  type UseCopyWithExpirationState,
  type UseCopyWithExpirationResult,
  useCopyWithExpiration,
} from "./use-copy-with-expiration";
