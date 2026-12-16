/**
 * Copy sensitivity markers for clipboard operations
 * 
 * Tracks the sensitivity level of copied content to inform
 * UX decisions about expiration, warnings, and user guidance.
 */

export enum CopySensitivity {
  /** Public or non-sensitive content (documentation links, etc) */
  PUBLIC = "public",
  /** Internal but not highly sensitive (user IDs, proof identifiers) */
  INTERNAL = "internal",
  /** Sensitive credentials or secrets (API keys, secrets, private keys) */
  SENSITIVE = "sensitive",
  /** Critical cryptographic material that should expire quickly */
  CRITICAL = "critical",
}

export interface CopyOperation {
  /** What is being copied */
  content: string;
  /** Sensitivity classification of the content */
  sensitivity: CopySensitivity;
  /** User-friendly label for the content being copied */
  label: string;
  /** Whether to show a warning before copying */
  requiresAcknowledgment?: boolean;
  /** Optional expiration time in milliseconds */
  expirationMs?: number;
  /** Additional context for security warnings */
  securityNote?: string;
}

/**
 * Get recommended expiration time based on sensitivity
 */
export function getRecommendedExpiration(sensitivity: CopySensitivity): number {
  const expirations: Record<CopySensitivity, number> = {
    [CopySensitivity.PUBLIC]: 0, // Don't expire
    [CopySensitivity.INTERNAL]: 60 * 60 * 1000, // 1 hour
    [CopySensitivity.SENSITIVE]: 10 * 60 * 1000, // 10 minutes
    [CopySensitivity.CRITICAL]: 2 * 60 * 1000, // 2 minutes
  };

  return expirations[sensitivity];
}

/**
 * Get user-friendly expiration text
 */
export function getExpirationText(expirationMs: number): string {
  if (!expirationMs) {
    return "No expiration";
  }

  const seconds = Math.round(expirationMs / 1000);
  
  if (seconds < 60) {
    return `Expires in ${seconds} seconds`;
  }

  const minutes = Math.round(seconds / 60);
  if (minutes < 60) {
    return `Expires in ${minutes} minute${minutes > 1 ? "s" : ""}`;
  }

  const hours = Math.round(minutes / 60);
  return `Expires in ${hours} hour${hours > 1 ? "s" : ""}`;
}

/**
 * Get security warning message for sensitivity level
 */
export function getSecurityWarning(
  sensitivity: CopySensitivity,
  customNote?: string
): string {
  const warnings: Record<CopySensitivity, string> = {
    [CopySensitivity.PUBLIC]:
      "This content is public and can be shared freely.",
    [CopySensitivity.INTERNAL]:
      "This content is internal and should not be shared publicly.",
    [CopySensitivity.SENSITIVE]:
      "This is sensitive information. Keep it secure and do not share.",
    [CopySensitivity.CRITICAL]:
      "This is a critical secret. Do not share with anyone. Clipboard will auto-clear for security.",
  };

  const baseMessage = warnings[sensitivity];
  return customNote ? `${baseMessage} ${customNote}` : baseMessage;
}
