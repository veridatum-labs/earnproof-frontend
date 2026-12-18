/**
 * Freighter wallet provider implementation.
 *
 * Adapts the Freighter Stellar wallet API to the WalletProvider interface,
 * enabling Freighter to participate in the multi-provider wallet system.
 *
 * Uses provider adapter for capability isolation to prevent malicious extensions
 * from mutating the global wallet state or inheriting existing sessions.
 */

import type { WalletProvider, ProviderConnectionState } from "../provider-types";
import {
  discoverFreighterProvider,
  validateProviderSnapshot,
  callProviderMethod,
  type ProviderCapabilitySnapshot,
} from "../provider-adapter";
import { appConfig } from "@/config/app";

async function loadFreighter(): Promise<{
  getAddress: typeof import("@stellar/freighter-api").getAddress;
  requestAccess: typeof import("@stellar/freighter-api").requestAccess;
  signMessage: typeof import("@stellar/freighter-api").signMessage;
}> {
  return import("@stellar/freighter-api");
}

function bytesToBase64(value: Uint8Array): string {
  let binary = "";
  value.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary);
}

/**
 * Freighter provider implementation.
 *
 * Connects to the Freighter browser extension and implements the
 * WalletProvider interface for integration with the multi-provider system.
 *
 * Uses immutable capability snapshots to isolate from malicious or concurrent
 * mutations of the global window.freighter object by hostile extensions.
 */
export class FreighterProvider implements WalletProvider {
  readonly id = "freighter" as const;
  readonly name = "Freighter" as const;

  private lastKnownAddress: string | null = null;
  private checkInProgress: Promise<void> | null = null;
  private capabilitySnapshot: ProviderCapabilitySnapshot | null = null;
  private snapshotCaptureTime: number = 0;

  /**
   * Check if Freighter is available in the browser.
   *
   * Performs discovery on-demand and captures an immutable capability snapshot
   * to protect against later mutations.
   *
   * @returns true if Freighter is loaded and accessible
   */
  isAvailable(): boolean {
    // Try to discover and validate Freighter
    const result = discoverFreighterProvider();
    if (result.valid && result.snapshot) {
      // Cache the snapshot for later use
      this.capabilitySnapshot = result.snapshot;
      this.snapshotCaptureTime = Date.now();
      return true;
    }
    return false;
  }

  /**
   * Get a reason why Freighter is unavailable.
   *
   * @returns A user-friendly reason, or null if available
   */
  getUnavailableReason(): string | null {
    if (this.isAvailable()) {
      return null;
    }
    return "Freighter is not installed. Install the Freighter extension to use this wallet provider.";
  }

  /**
   * Ensure capability snapshot is fresh and valid.
   * Re-discovers if snapshot is stale or invalid.
   */
  private ensureFreshSnapshot(): ProviderCapabilitySnapshot | null {
    // Check if snapshot is stale (older than 30 seconds)
    const isStale = Date.now() - this.snapshotCaptureTime > 30000;

    if (!this.capabilitySnapshot || isStale) {
      // Re-discover
      const result = discoverFreighterProvider();
      if (result.valid && result.snapshot) {
        this.capabilitySnapshot = result.snapshot;
        this.snapshotCaptureTime = Date.now();
        return result.snapshot;
      }
      return null;
    }

    // Validate existing snapshot hasn't been mutated
    if (!validateProviderSnapshot(this.capabilitySnapshot)) {
      this.capabilitySnapshot = null;
      return null;
    }

    return this.capabilitySnapshot;
  }

  /**
   * Get the currently connected Freighter address without prompting.
   *
   * @returns The connected address, or null if not connected
   */
  async getConnectedAddress(): Promise<string | null> {
    try {
      const snapshot = this.ensureFreshSnapshot();
      if (!snapshot) {
        return null;
      }

      // Use error-bounded method call through the adapter
      const result = await callProviderMethod<{ address?: string }>(
        snapshot,
        "getAddress"
      );

      if (result?.address) {
        this.lastKnownAddress = result.address;
        return result.address;
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Request Freighter access and return the connected address.
   *
   * Prompts the user if necessary. Returns null if the user declines
   * or Freighter is not available.
   *
   * @returns The connected address, or null if unable to connect
   */
  async requestAccess(): Promise<string | null> {
    try {
      const snapshot = this.ensureFreshSnapshot();
      if (!snapshot) {
        return null;
      }

      // First try requestAccess, which shows the Freighter dialog
      const access = await callProviderMethod<{ address?: string }>(
        snapshot,
        "requestAccess"
      );

      if (access?.address) {
        this.lastKnownAddress = access.address;
        return access.address;
      }

      // Fall back to getAddress if requestAccess didn't work
      const result = await callProviderMethod<{ address?: string }>(
        snapshot,
        "getAddress"
      );

      if (result?.address) {
        this.lastKnownAddress = result.address;
        return result.address;
      }

      return null;
    } catch {
      return null;
    }
  }

  /**
   * Sign a message with Freighter.
   *
   * @param message - The message to sign
   * @param walletAddress - The address to sign with
   * @returns The base64-encoded signature, or null on failure
   */
  async signMessage(message: string, walletAddress: string): Promise<string | null> {
    try {
      const snapshot = this.ensureFreshSnapshot();
      if (!snapshot) {
        return null;
      }

      const response = await callProviderMethod<{ signedMessage?: string | Uint8Array }>(
        snapshot,
        "signMessage",
        message,
        {
          networkPassphrase: appConfig.stellarNetworkPassphrase,
          address: walletAddress,
        }
      );

      if (!response?.signedMessage) {
        return null;
      }

      if (typeof response.signedMessage === "string") {
        return response.signedMessage;
      }

      return bytesToBase64(response.signedMessage);
    } catch {
      return null;
    }
  }

  /**
   * Disconnect from Freighter.
   *
   * Freighter doesn't currently support explicit disconnection,
   * so this is a no-op that fulfills the interface contract.
   */
  async disconnect(): Promise<void> {
    // Freighter doesn't support explicit disconnect
    // The user would need to revoke access via the extension itself
    this.lastKnownAddress = null;
    // Keep snapshot intact for potential reconnection
  }

  /**
   * Check Freighter's connection state and detect changes.
   *
   * @returns Promise that resolves when check is complete
   */
  async checkConnectionState(): Promise<void> {
    // Avoid concurrent checks
    if (this.checkInProgress) {
      await this.checkInProgress;
      return;
    }

    this.checkInProgress = (async () => {
      try {
        const address = await this.getConnectedAddress();
        if (address !== this.lastKnownAddress) {
          // Connection state changed; the caller should detect this
          // via ProviderChangeListener callbacks
        }
      } catch {
        // Silently handle errors in background check
      }
    })();

    await this.checkInProgress;
    this.checkInProgress = null;
  }
}
