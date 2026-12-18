/**
 * Wallet provider adapter with capability isolation.
 *
 * Wraps injected wallet provider globals behind a validated adapter,
 * creating immutable capability snapshots to prevent malicious extensions
 * from mutating globals or triggering unvalidated state changes.
 *
 * Key invariants:
 * - Provider globals are captured at discovery time, never re-read
 * - Capabilities are immutable snapshots validated at capture
 * - Unrecognized providers cannot inherit existing sessions
 * - Each provider instance is isolated and error-bounded
 */

import type { WalletProvider, WalletProviderId } from "./provider-types";

/**
 * Immutable snapshot of a provider's capabilities at discovery time.
 * Used to validate that provider continues to meet requirements.
 */
export interface ProviderCapabilitySnapshot {
  /** Global object reference (cached at discovery) */
  readonly global: any;
  /** Timestamp when snapshot was captured */
  readonly capturedAt: number;
  /** Hash of provider interface (for change detection) */
  readonly interfaceHash: string;
  /** Required methods present at capture time */
  readonly hasRequiredMethods: boolean;
}

/**
 * Validation result for a provider discovery attempt.
 */
export interface ProviderValidationResult {
  /** Whether provider passed validation */
  valid: boolean;
  /** Provider ID if valid */
  providerId?: WalletProviderId;
  /** Error reason if invalid */
  error?: string;
  /** Capability snapshot if valid */
  snapshot?: ProviderCapabilitySnapshot;
}

/**
 * Compute a simple hash of the provider interface.
 * Used to detect if the global object was replaced after discovery.
 */
function computeInterfaceHash(obj: any): string {
  try {
    const methods = Object.getOwnPropertyNames(obj)
      .filter((name) => typeof obj[name] === "function")
      .sort()
      .join(",");
    return `v1:${methods}`;
  } catch {
    return "v1:error";
  }
}

/**
 * Discover and validate the Freighter provider from the global window object.
 * Creates an immutable snapshot to prevent later mutations from affecting discovery.
 *
 * @returns Validation result with snapshot if discovered and valid
 */
export function discoverFreighterProvider(): ProviderValidationResult {
  if (typeof window === "undefined") {
    return {
      valid: false,
      error: "window not available (not in browser)",
    };
  }

  const freighterGlobal = (window as any).freighter;

  // Validate global exists
  if (!freighterGlobal || typeof freighterGlobal !== "object") {
    return {
      valid: false,
      error: "Freighter global not found or not an object",
    };
  }

  // Validate required methods exist at discovery time
  const requiredMethods = ["getAddress", "requestAccess", "signMessage"];
  const hasRequiredMethods = requiredMethods.every(
    (method) => typeof freighterGlobal[method] === "function"
  );

  if (!hasRequiredMethods) {
    return {
      valid: false,
      error: `Freighter missing required methods (found: ${Object.getOwnPropertyNames(freighterGlobal).filter((n) => typeof freighterGlobal[n] === "function").join(", ")})`,
    };
  }

  // Create immutable snapshot
  const snapshot: ProviderCapabilitySnapshot = Object.freeze({
    global: freighterGlobal,
    capturedAt: Date.now(),
    interfaceHash: computeInterfaceHash(freighterGlobal),
    hasRequiredMethods: true,
  });

  return {
    valid: true,
    providerId: "freighter",
    snapshot,
  };
}

/**
 * Validate that a captured provider snapshot is still valid.
 * Checks that the global hasn't been replaced and interface is intact.
 *
 * @param snapshot The snapshot to validate
 * @returns true if snapshot is still valid, false if provider was mutated
 */
export function validateProviderSnapshot(snapshot: ProviderCapabilitySnapshot): boolean {
  if (!snapshot || !snapshot.global) {
    return false;
  }

  try {
    // Check that the global is still the same object
    // (reference equality, not deep equality)
    if (typeof window === "undefined") {
      return false;
    }

    if ((window as any).freighter !== snapshot.global) {
      // Global was replaced after discovery
      return false;
    }

    // Check that interface hash hasn't changed (methods weren't removed)
    const currentHash = computeInterfaceHash(snapshot.global);
    if (currentHash !== snapshot.interfaceHash) {
      // Interface was modified
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * Create a frozen copy of an object (shallow freeze) for safe passing to callers.
 * Prevents accidental mutation of internal state.
 */
export function deepFreezeSnapshot<T extends object>(obj: T): Readonly<T> {
  return Object.freeze(Object.assign({}, obj));
}

/**
 * Error-bounded wrapper for calling a provider method.
 * Ensures errors don't escape to caller and returns null on any error.
 *
 * @param snapshot The provider snapshot
 * @param methodName The method to call
 * @param args Arguments to pass
 * @returns Result or null on error
 */
export async function callProviderMethod<T>(
  snapshot: ProviderCapabilitySnapshot | null,
  methodName: string,
  ...args: any[]
): Promise<T | null> {
  if (!snapshot) {
    return null;
  }

  try {
    // Validate snapshot is still fresh
    if (!validateProviderSnapshot(snapshot)) {
      return null;
    }

    const method = snapshot.global[methodName];
    if (typeof method !== "function") {
      return null;
    }

    const result = await method.apply(snapshot.global, args);
    return result ?? null;
  } catch (error) {
    // Log error for debugging but don't propagate
    console.error(`Provider method error (${methodName}):`, error);
    return null;
  }
}
