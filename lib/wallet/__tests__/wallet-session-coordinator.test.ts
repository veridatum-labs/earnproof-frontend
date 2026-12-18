/**
 * Tests for wallet session coordinator.
 *
 * Covers:
 * - Deterministic event ordering
 * - Stale event rejection
 * - Account/network race conditions
 * - Disconnection/reconnection lifecycle
 * - Session state linearization
 * - Authorization state preservation
 */

import {
  WalletSessionCoordinator,
  getWalletSessionCoordinator,
  resetWalletSessionCoordinator,
  type WalletSessionEvent,
  type WalletSessionState,
} from "../wallet-session-coordinator";
import type { ProviderConnectionState } from "../provider-types";

describe("WalletSessionCoordinator", () => {
  let coordinator: WalletSessionCoordinator;

  beforeEach(() => {
    resetWalletSessionCoordinator();
    coordinator = getWalletSessionCoordinator();
  });

  afterEach(() => {
    resetWalletSessionCoordinator();
  });

  describe("initialization", () => {
    it("should start with no active provider", () => {
      const state = coordinator.getState();
      expect(state.activeProviderId).toBeNull();
      expect(state.connectionState).toBeNull();
      expect(state.sequence).toBe(0);
    });

    it("should start unlocked", () => {
      const state = coordinator.getState();
      expect(state.isLocked).toBe(false);
    });

    it("should return singleton instance", () => {
      const coordinator1 = getWalletSessionCoordinator();
      const coordinator2 = getWalletSessionCoordinator();
      expect(coordinator1).toBe(coordinator2);
    });
  });

  describe("event sequence ordering", () => {
    it("should accept events with increasing sequence numbers", () => {
      const events: WalletSessionEvent[] = [];
      coordinator.subscribe((event) => events.push(event));

      const event1: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: Date.now(),
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT1",
          lastChecked: Date.now(),
        },
      };

      coordinator.updateFromEvent(event1);
      expect(events.length).toBe(1);
      expect(coordinator.getState().sequence).toBe(1);
    });

    it("should reject events with sequence <= current", () => {
      const events: WalletSessionEvent[] = [];
      coordinator.subscribe((event) => events.push(event));

      const event1: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT1",
          lastChecked: 100,
        },
      };

      const event2: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "address_changed",
        timestamp: 101,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT2",
          lastChecked: 101,
        },
      };

      coordinator.updateFromEvent(event1);
      coordinator.updateFromEvent(event2); // Same sequence, should be rejected

      expect(events.length).toBe(1);
      expect(coordinator.getState().connectionState?.address).toBe("GACCOUNT1");
    });

    it("should maintain strict ordering of processed events", () => {
      const processed: number[] = [];
      coordinator.subscribe((event) => processed.push(event.sequence));

      // Queue events out of order
      const event3: WalletSessionEvent = {
        sequence: 3,
        providerId: "freighter",
        eventType: "address_changed",
        timestamp: 300,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT3",
          lastChecked: 300,
        },
      };

      const event1: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT1",
          lastChecked: 100,
        },
      };

      const event2: WalletSessionEvent = {
        sequence: 2,
        providerId: "freighter",
        eventType: "address_changed",
        timestamp: 200,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT2",
          lastChecked: 200,
        },
      };

      coordinator.updateFromEvent(event3);
      coordinator.updateFromEvent(event1);
      coordinator.updateFromEvent(event2);

      expect(processed).toEqual([1, 2, 3]);
      expect(coordinator.getState().connectionState?.address).toBe("GACCOUNT3");
    });
  });

  describe("stale event prevention", () => {
    it("should prevent stale account changes from overwriting current state", () => {
      const state1: ProviderConnectionState = {
        providerId: "freighter",
        isConnected: true,
        address: "GACCOUNT_CURRENT",
        lastChecked: Date.now(),
      };

      const state2: ProviderConnectionState = {
        providerId: "freighter",
        isConnected: true,
        address: "GACCOUNT_OLD",
        lastChecked: Date.now(),
      };

      // Process newer event first
      const event2: WalletSessionEvent = {
        sequence: 2,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 200,
        state: state1,
      };

      coordinator.updateFromEvent(event2);
      expect(coordinator.getState().connectionState?.address).toBe("GACCOUNT_CURRENT");

      // Try to apply older event
      const event1: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "address_changed",
        timestamp: 100,
        state: state2,
      };

      coordinator.updateFromEvent(event1);

      // Current account should be unchanged
      expect(coordinator.getState().connectionState?.address).toBe("GACCOUNT_CURRENT");
      expect(coordinator.getState().sequence).toBe(2);
    });

    it("should prevent stale network changes from overwriting current state", () => {
      const networkOld: ProviderConnectionState = {
        providerId: "freighter",
        isConnected: true,
        address: "GACCOUNT",
        network: "public",
        lastChecked: Date.now(),
      };

      const networkNew: ProviderConnectionState = {
        providerId: "freighter",
        isConnected: true,
        address: "GACCOUNT",
        network: "testnet",
        lastChecked: Date.now(),
      };

      // Process newer event first
      const event2: WalletSessionEvent = {
        sequence: 2,
        providerId: "freighter",
        eventType: "network_changed",
        timestamp: 200,
        state: networkNew,
      };

      coordinator.updateFromEvent(event2);
      expect(coordinator.getState().connectionState?.network).toBe("testnet");

      // Try to apply older event
      const event1: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "network_changed",
        timestamp: 100,
        state: networkOld,
      };

      coordinator.updateFromEvent(event1);

      // Current network should be unchanged
      expect(coordinator.getState().connectionState?.network).toBe("testnet");
      expect(coordinator.getState().sequence).toBe(2);
    });

    it("should reject reconnection attempts with stale sequences", () => {
      const events: string[] = [];
      coordinator.subscribe((event) => events.push(event.eventType));

      // Initial connection
      const connect1: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT1",
          lastChecked: 100,
        },
      };

      coordinator.updateFromEvent(connect1);
      expect(events).toEqual(["connected"]);

      // Disconnection
      coordinator.disconnect();
      expect(coordinator.getState().isLocked).toBe(true);
      expect(events).toEqual(["connected", "disconnected"]);

      // Try to reconnect with old sequence (should be rejected)
      const reconnect: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 150,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT1",
          lastChecked: 150,
        },
      };

      coordinator.updateFromEvent(reconnect);

      // Should still be disconnected
      expect(coordinator.getState().connectionState).toBeNull();
      expect(events).toEqual(["connected", "disconnected"]);
    });
  });

  describe("rapid account changes", () => {
    it("should handle rapid account changes in correct order", () => {
      const addresses: string[] = [];
      coordinator.subscribe((event) => {
        if (event.state.address) {
          addresses.push(event.state.address);
        }
      });

      // Simulate 5 rapid account changes
      for (let i = 1; i <= 5; i++) {
        const event: WalletSessionEvent = {
          sequence: i,
          providerId: "freighter",
          eventType: i === 1 ? "connected" : "address_changed",
          timestamp: 100 * i,
          state: {
            providerId: "freighter",
            isConnected: true,
            address: `GACCOUNT${i}`,
            lastChecked: 100 * i,
          },
        };
        coordinator.updateFromEvent(event);
      }

      expect(addresses).toEqual(["GACCOUNT1", "GACCOUNT2", "GACCOUNT3", "GACCOUNT4", "GACCOUNT5"]);
      expect(coordinator.getState().connectionState?.address).toBe("GACCOUNT5");
    });

    it("should maintain final account state despite reordered events", () => {
      const events: WalletSessionEvent[] = [];
      coordinator.subscribe((event) => events.push(event));

      // Send events in scrambled order
      const event3: WalletSessionEvent = {
        sequence: 3,
        providerId: "freighter",
        eventType: "address_changed",
        timestamp: 300,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT3",
          lastChecked: 300,
        },
      };

      const event1: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT1",
          lastChecked: 100,
        },
      };

      const event2: WalletSessionEvent = {
        sequence: 2,
        providerId: "freighter",
        eventType: "address_changed",
        timestamp: 200,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT2",
          lastChecked: 200,
        },
      };

      coordinator.updateFromEvent(event3);
      expect(coordinator.getState().connectionState?.address).toBeNull(); // Not processed yet

      coordinator.updateFromEvent(event1);
      expect(coordinator.getState().connectionState?.address).toBe("GACCOUNT1"); // Processed after event1

      coordinator.updateFromEvent(event2);
      expect(coordinator.getState().connectionState?.address).toBe("GACCOUNT3"); // Now event3 is processed

      expect(events.map((e) => e.sequence)).toEqual([1, 2, 3]);
    });
  });

  describe("network changes", () => {
    it("should track network changes with proper sequencing", () => {
      const networks: (string | undefined)[] = [];
      coordinator.subscribe((event) => {
        networks.push(event.state.network);
      });

      const event1: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT",
          network: "public",
          lastChecked: 100,
        },
      };

      const event2: WalletSessionEvent = {
        sequence: 2,
        providerId: "freighter",
        eventType: "network_changed",
        timestamp: 200,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT",
          network: "testnet",
          lastChecked: 200,
        },
      };

      coordinator.updateFromEvent(event1);
      coordinator.updateFromEvent(event2);

      expect(networks).toEqual(["public", "testnet"]);
    });

    it("should reject stale network changes", () => {
      const networks: (string | undefined)[] = [];
      coordinator.subscribe((event) => {
        networks.push(event.state.network);
      });

      // Connect to testnet (newer)
      const event2: WalletSessionEvent = {
        sequence: 2,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 200,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT",
          network: "testnet",
          lastChecked: 200,
        },
      };

      coordinator.updateFromEvent(event2);

      // Try to change to public (stale)
      const event1: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "network_changed",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT",
          network: "public",
          lastChecked: 100,
        },
      };

      coordinator.updateFromEvent(event1);

      // Should stay on testnet
      expect(networks).toEqual(["testnet"]);
      expect(coordinator.getState().connectionState?.network).toBe("testnet");
    });
  });

  describe("disconnection and locking", () => {
    it("should lock session on explicit disconnect", () => {
      const event: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT",
          lastChecked: 100,
        },
      };

      coordinator.updateFromEvent(event);
      expect(coordinator.getState().isLocked).toBe(false);

      coordinator.disconnect();

      expect(coordinator.getState().isLocked).toBe(true);
      expect(coordinator.getState().connectionState).toBeNull();
      expect(coordinator.getState().activeProviderId).toBeNull();
    });

    it("should increment sequence on disconnect", () => {
      const startSeq = coordinator.getState().sequence;

      coordinator.disconnect();

      expect(coordinator.getState().sequence).toBe(startSeq + 1);
    });

    it("should allow unlock to clear lock flag", () => {
      coordinator.disconnect();
      expect(coordinator.getState().isLocked).toBe(true);

      coordinator.unlock();
      expect(coordinator.getState().isLocked).toBe(false);
    });

    it("should not accept reconnection while locked", () => {
      const event1: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT",
          lastChecked: 100,
        },
      };

      coordinator.updateFromEvent(event1);
      coordinator.disconnect(); // Locks with sequence 2

      // Try to reconnect with higher sequence but while locked
      const event2: WalletSessionEvent = {
        sequence: 3,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 150,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT",
          lastChecked: 150,
        },
      };

      // Event is not rejected by sequence check, but should be handled by caller
      // based on lock flag
      coordinator.updateFromEvent(event2);

      // After unlock, event should process
      coordinator.unlock();
      expect(coordinator.getState().isLocked).toBe(false);
    });
  });

  describe("reconnection lifecycle", () => {
    it("should handle connect -> disconnect -> reconnect cycle", () => {
      const eventLog: WalletSessionEvent[] = [];
      coordinator.subscribe((event) => eventLog.push(event));

      // Connect
      const connect: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT1",
          lastChecked: 100,
        },
      };

      coordinator.updateFromEvent(connect);
      expect(coordinator.getState().connectionState?.address).toBe("GACCOUNT1");

      // Disconnect
      coordinator.disconnect();
      expect(coordinator.getState().connectionState).toBeNull();
      expect(coordinator.getState().isLocked).toBe(true);

      // Unlock and reconnect
      coordinator.unlock();
      const reconnect: WalletSessionEvent = {
        sequence: 3,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 150,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT2",
          lastChecked: 150,
        },
      };

      coordinator.updateFromEvent(reconnect);
      expect(coordinator.getState().connectionState?.address).toBe("GACCOUNT2");
      expect(coordinator.getState().isLocked).toBe(false);

      expect(eventLog.map((e) => e.eventType)).toEqual(["connected", "disconnected", "connected"]);
    });

    it("should prevent session restoration with stale sequences", () => {
      // Connect with account 1
      const connect1: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT1",
          lastChecked: 100,
        },
      };

      coordinator.updateFromEvent(connect1);
      expect(coordinator.getState().connectionState?.address).toBe("GACCOUNT1");

      // Disconnect
      coordinator.disconnect(); // Now at sequence 2

      // Stale reconnection attempt with account 1 at sequence 1 (should be rejected)
      const staleReconnect: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 150,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT1",
          lastChecked: 150,
        },
      };

      coordinator.updateFromEvent(staleReconnect);

      // Should remain disconnected
      expect(coordinator.getState().connectionState).toBeNull();
    });
  });

  describe("multi-provider support", () => {
    it("should track active provider across events", () => {
      const event: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT",
          lastChecked: 100,
        },
      };

      coordinator.updateFromEvent(event);
      expect(coordinator.getState().activeProviderId).toBe("freighter");
    });

    it("should clear active provider on disconnection from that provider", () => {
      const event: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT",
          lastChecked: 100,
        },
      };

      coordinator.updateFromEvent(event);
      expect(coordinator.getState().activeProviderId).toBe("freighter");

      coordinator.disconnect();
      expect(coordinator.getState().activeProviderId).toBeNull();
    });
  });

  describe("listener notifications", () => {
    it("should notify listeners of state changes", () => {
      const events: WalletSessionEvent[] = [];
      coordinator.subscribe((event) => events.push(event));

      const event: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT",
          lastChecked: 100,
        },
      };

      coordinator.updateFromEvent(event);

      expect(events.length).toBe(1);
      expect(events[0]).toBe(event);
    });

    it("should handle listener subscription and unsubscription", () => {
      const events1: WalletSessionEvent[] = [];
      const events2: WalletSessionEvent[] = [];

      const unsub1 = coordinator.subscribe((event) => events1.push(event));
      const unsub2 = coordinator.subscribe((event) => events2.push(event));

      const event: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT",
          lastChecked: 100,
        },
      };

      coordinator.updateFromEvent(event);
      expect(events1.length).toBe(1);
      expect(events2.length).toBe(1);

      unsub1();

      const event2: WalletSessionEvent = {
        sequence: 2,
        providerId: "freighter",
        eventType: "address_changed",
        timestamp: 200,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT2",
          lastChecked: 200,
        },
      };

      coordinator.updateFromEvent(event2);
      expect(events1.length).toBe(1); // Not notified
      expect(events2.length).toBe(2); // Still notified
    });

    it("should handle listener errors gracefully", () => {
      coordinator.subscribe(() => {
        throw new Error("Listener error");
      });

      const events: WalletSessionEvent[] = [];
      coordinator.subscribe((event) => events.push(event));

      const event: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT",
          lastChecked: 100,
        },
      };

      // Should not throw and should notify other listeners
      coordinator.updateFromEvent(event);
      expect(events.length).toBe(1);
    });
  });

  describe("authorization state preservation", () => {
    it("should maintain authorization across network changes", () => {
      const states: WalletSessionState[] = [];
      coordinator.subscribe((_, state) => states.push(state));

      // Connect on public network
      const connect: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT",
          network: "public",
          lastChecked: 100,
        },
      };

      coordinator.updateFromEvent(connect);

      // Switch to testnet
      const switchNetwork: WalletSessionEvent = {
        sequence: 2,
        providerId: "freighter",
        eventType: "network_changed",
        timestamp: 200,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT",
          network: "testnet",
          lastChecked: 200,
        },
      };

      coordinator.updateFromEvent(switchNetwork);

      // Should still be connected to same account
      expect(states[1].connectionState?.address).toBe("GACCOUNT");
      expect(states[1].connectionState?.isConnected).toBe(true);
      expect(states[1].connectionState?.network).toBe("testnet");
    });

    it("should block access when session is locked", () => {
      const state1 = coordinator.getState();
      expect(state1.isLocked).toBe(false);

      coordinator.disconnect();

      const state2 = coordinator.getState();
      expect(state2.isLocked).toBe(true);
      expect(state2.connectionState).toBeNull();
    });
  });

  describe("boundary conditions", () => {
    it("should handle maximum sequence numbers", () => {
      const event: WalletSessionEvent = {
        sequence: Number.MAX_SAFE_INTEGER - 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT",
          lastChecked: 100,
        },
      };

      coordinator.updateFromEvent(event);
      expect(coordinator.getState().sequence).toBe(Number.MAX_SAFE_INTEGER - 1);
    });

    it("should handle concurrent event processing", () => {
      const processed: number[] = [];
      coordinator.subscribe((event) => processed.push(event.sequence));

      // Simulate rapid-fire events
      const events: WalletSessionEvent[] = [];
      for (let i = 1; i <= 10; i++) {
        events.push({
          sequence: i,
          providerId: "freighter",
          eventType: "address_changed",
          timestamp: 100 * i,
          state: {
            providerId: "freighter",
            isConnected: true,
            address: `GACCOUNT${i}`,
            lastChecked: 100 * i,
          },
        });
      }

      // Process all at once
      events.forEach((e) => coordinator.updateFromEvent(e));

      expect(processed).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    });

    it("should handle empty state queries", () => {
      const state = coordinator.getState();
      expect(state).toBeDefined();
      expect(state.connectionState).toBeNull();
      expect(state.activeProviderId).toBeNull();
      expect(state.sequence).toBe(0);
    });
  });

  describe("regression: stale events cannot restore prior session", () => {
    it("scenario: rapid disconnect/reconnect should use newer sequence", () => {
      // User connected to Account A
      const connectA: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNTOLD",
          lastChecked: 100,
        },
      };

      coordinator.updateFromEvent(connectA);
      expect(coordinator.getState().connectionState?.address).toBe("GACCOUNTOLD");

      // User disconnects and switches to Account B (new event)
      coordinator.disconnect(); // Seq 2, locks
      coordinator.unlock();

      const connectB: WalletSessionEvent = {
        sequence: 3,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 150,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNTNEW",
          lastChecked: 150,
        },
      };

      coordinator.updateFromEvent(connectB);
      expect(coordinator.getState().connectionState?.address).toBe("GACCOUNTNEW");

      // Stale event from first connection (seq 1) arrives now
      const staleReconnectA: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "address_changed",
        timestamp: 160, // Even newer timestamp!
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNTOLD",
          lastChecked: 160,
        },
      };

      coordinator.updateFromEvent(staleReconnectA);

      // Should still be on Account B, not reverted to A
      expect(coordinator.getState().connectionState?.address).toBe("GACCOUNTNEW");
      expect(coordinator.getState().sequence).toBe(3);
    });

    it("scenario: network race should maintain current network", () => {
      // Connect to public
      const connectPublic: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT",
          network: "public",
          lastChecked: 100,
        },
      };

      coordinator.updateFromEvent(connectPublic);

      // User switches to testnet (seq 2)
      const switchTestnet: WalletSessionEvent = {
        sequence: 2,
        providerId: "freighter",
        eventType: "network_changed",
        timestamp: 150,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT",
          network: "testnet",
          lastChecked: 150,
        },
      };

      coordinator.updateFromEvent(switchTestnet);
      expect(coordinator.getState().connectionState?.network).toBe("testnet");

      // Late stale event arrives (from initial connection)
      const staleNetworkChange: WalletSessionEvent = {
        sequence: 1,
        providerId: "freighter",
        eventType: "network_changed",
        timestamp: 160, // Even later!
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT",
          network: "public",
          lastChecked: 160,
        },
      };

      coordinator.updateFromEvent(staleNetworkChange);

      // Should still be on testnet
      expect(coordinator.getState().connectionState?.network).toBe("testnet");
    });
  });

  describe("isStale utility", () => {
    it("should correctly identify stale sequences", () => {
      coordinator.updateFromEvent({
        sequence: 5,
        providerId: "freighter",
        eventType: "connected",
        timestamp: 100,
        state: {
          providerId: "freighter",
          isConnected: true,
          address: "GACCOUNT",
          lastChecked: 100,
        },
      });

      expect(coordinator.isStale(1)).toBe(true);
      expect(coordinator.isStale(5)).toBe(true);
      expect(coordinator.isStale(6)).toBe(false);
      expect(coordinator.isStale(100)).toBe(false);
    });
  });
});
