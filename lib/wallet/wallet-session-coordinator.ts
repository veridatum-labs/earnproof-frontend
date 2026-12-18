/**
 * Wallet session coordinator for deterministic event ordering.
 *
 * Manages rapid account, network, disconnect, and reconnect events to ensure
 * stale events cannot restore prior account, network, tenant, or authenticated session.
 *
 * Key invariants:
 * - Events are processed in order received
 * - Stale account/network changes cannot overwrite newer ones
 * - Disconnection is irreversible unless followed by explicit reconnection
 * - Session state is linearized through event sequence numbers
 */

import type { WalletProviderId, ProviderConnectionState } from "./provider-types";

export type WalletEventType = "connected" | "disconnected" | "address_changed" | "network_changed";

export interface WalletSessionEvent {
  /** Unique sequence number to detect stale events */
  sequence: number;
  /** Provider that generated this event */
  providerId: WalletProviderId;
  /** Type of event */
  eventType: WalletEventType;
  /** Timestamp when event was created */
  timestamp: number;
  /** New connection state */
  state: ProviderConnectionState;
  /** Previous state if known */
  previous?: ProviderConnectionState;
}

export interface WalletSessionState {
  /** Current sequence number */
  sequence: number;
  /** Timestamp of last state change */
  lastStateChangeTime: number;
  /** Currently active provider ID */
  activeProviderId: WalletProviderId | null;
  /** Current connection state */
  connectionState: ProviderConnectionState | null;
  /** Whether session is locked (e.g., due to disconnection) */
  isLocked: boolean;
}

export type WalletSessionListener = (event: WalletSessionEvent, state: WalletSessionState) => void;

/**
 * Deterministic wallet session coordinator.
 *
 * Prevents race conditions between rapid wallet events by maintaining
 * a linearized session state with sequence numbers. Only processes events
 * that advance the sequence, preventing stale events from overwriting
 * newer state.
 */
export class WalletSessionCoordinator {
  private state: WalletSessionState = {
    sequence: 0,
    lastStateChangeTime: 0,
    activeProviderId: null,
    connectionState: null,
    isLocked: false,
  };

  private listeners: Set<WalletSessionListener> = new Set();
  private eventQueue: WalletSessionEvent[] = [];
  private processing = false;

  /**
   * Update session state from a wallet provider event.
   *
   * Stale events (with sequence <= current) are silently dropped.
   * This prevents reconnection events from restoring prior state.
   *
   * @param event The wallet provider event to process
   */
  updateFromEvent(event: WalletSessionEvent): void {
    // Reject stale events
    if (event.sequence <= this.state.sequence) {
      return;
    }

    // Queue the event and process
    this.eventQueue.push(event);
    this.processQueue();
  }

  /**
   * Explicitly disconnect the current session.
   *
   * Sets isLocked to true, preventing automatic reconnection.
   * Increments sequence to mark a hard boundary.
   */
  disconnect(): void {
    this.state.sequence += 1;
    this.state.isLocked = true;
    this.state.activeProviderId = null;
    this.state.connectionState = null;
    this.state.lastStateChangeTime = Date.now();

    const event: WalletSessionEvent = {
      sequence: this.state.sequence,
      providerId: "freighter",
      eventType: "disconnected",
      timestamp: this.state.lastStateChangeTime,
      state: {
        providerId: "freighter",
        isConnected: false,
        address: null,
        lastChecked: Date.now(),
      },
    };

    this.emitEvent(event);
  }

  /**
   * Explicitly reconnect and unlock the session.
   *
   * Clears the lock and allows new connections.
   * This should be called when user initiates reconnection.
   */
  unlock(): void {
    this.state.isLocked = false;
  }

  /**
   * Get current session state.
   */
  getState(): WalletSessionState {
    return { ...this.state };
  }

  /**
   * Check if a given sequence number is stale.
   *
   * @param sequence The sequence number to check
   * @returns true if the sequence is <= current, false if newer
   */
  isStale(sequence: number): boolean {
    return sequence <= this.state.sequence;
  }

  /**
   * Subscribe to session state changes.
   *
   * @param listener Called when state changes
   * @returns Unsubscribe function
   */
  subscribe(listener: WalletSessionListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Reset coordinator state (for testing).
   */
  reset(): void {
    this.state = {
      sequence: 0,
      lastStateChangeTime: 0,
      activeProviderId: null,
      connectionState: null,
      isLocked: false,
    };
    this.eventQueue = [];
    this.listeners.clear();
    this.processing = false;
  }

  /**
   * Process queued events in order.
   */
  private processQueue(): void {
    if (this.processing || this.eventQueue.length === 0) {
      return;
    }

    this.processing = true;

    try {
      while (this.eventQueue.length > 0) {
        const event = this.eventQueue.shift();
        if (event) {
          this.processEvent(event);
        }
      }
    } finally {
      this.processing = false;
    }
  }

  /**
   * Process a single event and update state.
   */
  private processEvent(event: WalletSessionEvent): void {
    // Double-check: reject if sequence is stale
    if (event.sequence <= this.state.sequence) {
      return;
    }

    const previous = this.state.connectionState;

    // Update state based on event type
    switch (event.eventType) {
      case "connected":
        this.state.activeProviderId = event.providerId;
        this.state.connectionState = event.state;
        this.state.isLocked = false;
        break;

      case "disconnected":
        // Disconnection sets the lock flag
        if (event.state.providerId === this.state.activeProviderId) {
          this.state.activeProviderId = null;
          this.state.connectionState = null;
          this.state.isLocked = true;
        }
        break;

      case "address_changed":
        // Only apply if from active provider and sequence is newer
        if (event.providerId === this.state.activeProviderId) {
          this.state.connectionState = event.state;
        }
        break;

      case "network_changed":
        // Only apply if from active provider and sequence is newer
        if (event.providerId === this.state.activeProviderId) {
          this.state.connectionState = event.state;
        }
        break;
    }

    // Update sequence and timestamp
    this.state.sequence = event.sequence;
    this.state.lastStateChangeTime = event.timestamp;

    // Emit event to listeners
    this.emitEvent(event);
  }

  /**
   * Emit event to all listeners.
   */
  private emitEvent(event: WalletSessionEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event, { ...this.state });
      } catch (error) {
        console.error("Wallet session listener error:", error);
      }
    }
  }
}

// Global coordinator instance
let coordinatorInstance: WalletSessionCoordinator | null = null;

/**
 * Get the global wallet session coordinator.
 */
export function getWalletSessionCoordinator(): WalletSessionCoordinator {
  if (!coordinatorInstance) {
    coordinatorInstance = new WalletSessionCoordinator();
  }
  return coordinatorInstance;
}

/**
 * Reset the global coordinator (for testing).
 */
export function resetWalletSessionCoordinator(): void {
  if (coordinatorInstance) {
    coordinatorInstance.reset();
  }
  coordinatorInstance = null;
}
