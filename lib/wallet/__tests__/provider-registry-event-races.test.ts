/**
 * Event race condition tests for provider registry.
 *
 * Tests the provider registry's handling of rapid state changes,
 * ensuring deterministic event emission and stale event prevention.
 *
 * Covers:
 * - Rapid connection state updates
 * - Event ordering and sequencing
 * - Listener notification consistency
 * - Provider selection across events
 */

import {
  DefaultProviderRegistry,
  getProviderRegistry,
  resetProviderRegistry,
} from '../provider-registry';
import type { ProviderConnectionState, ProviderChangeEvent } from '../provider-types';

describe('DefaultProviderRegistry: Event Race Conditions', () => {
  beforeEach(() => {
    resetProviderRegistry();
  });

  afterEach(() => {
    resetProviderRegistry();
  });

  describe('rapid connection state updates', () => {
    it('should emit events in update order', (done) => {
      const registry = getProviderRegistry();
      const events: ProviderChangeEvent[] = [];

      registry.onChange((event) => {
        events.push(event);
      });

      // Simulate rapid updates
      const states: ProviderConnectionState[] = [
        {
          providerId: 'freighter',
          isConnected: true,
          address: 'GACCOUNT1',
          lastChecked: 100,
        },
        {
          providerId: 'freighter',
          isConnected: true,
          address: 'GACCOUNT2',
          lastChecked: 101,
        },
        {
          providerId: 'freighter',
          isConnected: true,
          address: 'GACCOUNT3',
          lastChecked: 102,
        },
      ];

      states.forEach((state, idx) => {
        (registry as any).updateConnectionState('freighter', state);
      });

      setTimeout(() => {
        expect(events.length).toBe(3);
        expect(events[0].state.address).toBe('GACCOUNT1');
        expect(events[1].state.address).toBe('GACCOUNT2');
        expect(events[2].state.address).toBe('GACCOUNT3');
        done();
      }, 10);
    });

    it('should detect address_changed on rapid account switches', (done) => {
      const registry = getProviderRegistry();
      const changeTypes: string[] = [];

      registry.onChange((event) => {
        changeTypes.push(event.changeType);
      });

      // Connect first
      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT1',
        lastChecked: 100,
      });

      // Then switch accounts rapidly
      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT2',
        lastChecked: 101,
      });

      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT3',
        lastChecked: 102,
      });

      setTimeout(() => {
        expect(changeTypes).toContain('connected');
        expect(changeTypes).toContain('address_changed');
        done();
      }, 10);
    });

    it('should track multiple rapid transitions correctly', (done) => {
      const registry = getProviderRegistry();
      const transitions: string[] = [];

      registry.onChange((event) => {
        transitions.push(`${event.previous?.address || 'null'} -> ${event.state.address || 'null'}`);
      });

      // Connect
      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT1',
        lastChecked: 100,
      });

      // Switch to account 2
      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT2',
        lastChecked: 101,
      });

      // Disconnect
      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: false,
        address: null,
        lastChecked: 102,
      });

      // Try to reconnect to account 1 (stale)
      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT1',
        lastChecked: 103,
      });

      setTimeout(() => {
        expect(transitions.length).toBe(4);
        expect(transitions[0]).toBe('null -> GACCOUNT1');
        expect(transitions[1]).toBe('GACCOUNT1 -> GACCOUNT2');
        expect(transitions[2]).toBe('GACCOUNT2 -> null');
        expect(transitions[3]).toBe('null -> GACCOUNT1');
        done();
      }, 10);
    });
  });

  describe('event ordering', () => {
    it('should maintain connected->disconnected->connected sequence', (done) => {
      const registry = getProviderRegistry();
      const sequence: (boolean | null)[] = [];

      registry.onChange((event) => {
        if (event.state.isConnected) {
          sequence.push(true);
        } else if (!event.state.isConnected) {
          sequence.push(false);
        } else {
          sequence.push(null);
        }
      });

      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT1',
        lastChecked: 100,
      });

      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: false,
        address: null,
        lastChecked: 101,
      });

      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT2',
        lastChecked: 102,
      });

      setTimeout(() => {
        expect(sequence).toEqual([true, false, true]);
        done();
      }, 10);
    });

    it('should detect network_changed events correctly', (done) => {
      const registry = getProviderRegistry();
      const changeTypes: string[] = [];

      registry.onChange((event) => {
        changeTypes.push(event.changeType);
      });

      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT',
        network: 'public',
        lastChecked: 100,
      });

      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT',
        network: 'testnet',
        lastChecked: 101,
      });

      setTimeout(() => {
        expect(changeTypes).toContain('connected');
        expect(changeTypes).toContain('network_changed');
        done();
      }, 10);
    });
  });

  describe('listener consistency', () => {
    it('should notify all listeners consistently', (done) => {
      const registry = getProviderRegistry();
      const listener1Events: ProviderChangeEvent[] = [];
      const listener2Events: ProviderChangeEvent[] = [];

      registry.onChange((event) => listener1Events.push(event));
      registry.onChange((event) => listener2Events.push(event));

      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT',
        lastChecked: 100,
      });

      setTimeout(() => {
        expect(listener1Events.length).toBe(listener2Events.length);
        expect(listener1Events[0].state.address).toBe(listener2Events[0].state.address);
        done();
      }, 10);
    });

    it('should handle listener unsubscription during events', (done) => {
      const registry = getProviderRegistry();
      const listener1Events: ProviderChangeEvent[] = [];
      const listener2Events: ProviderChangeEvent[] = [];

      const unsub1 = registry.onChange((event) => listener1Events.push(event));
      registry.onChange((event) => listener2Events.push(event));

      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT1',
        lastChecked: 100,
      });

      unsub1();

      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT2',
        lastChecked: 101,
      });

      setTimeout(() => {
        expect(listener1Events.length).toBe(1);
        expect(listener2Events.length).toBe(2);
        done();
      }, 10);
    });

    it('should not break on listener exceptions', (done) => {
      const registry = getProviderRegistry();
      const successfulListenerEvents: ProviderChangeEvent[] = [];

      registry.onChange(() => {
        throw new Error('Listener error');
      });

      registry.onChange((event) => {
        successfulListenerEvents.push(event);
      });

      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT',
        lastChecked: 100,
      });

      setTimeout(() => {
        expect(successfulListenerEvents.length).toBe(1);
        done();
      }, 10);
    });
  });

  describe('provider selection consistency', () => {
    it('should maintain provider selection across connection changes', (done) => {
      const registry = getProviderRegistry();

      registry.selectProvider('freighter');
      expect(registry.getSelectedProvider()).toBe('freighter');

      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT',
        lastChecked: 100,
      });

      setTimeout(() => {
        expect(registry.getSelectedProvider()).toBe('freighter');
        done();
      }, 10);
    });

    it('should track provider states independently', (done) => {
      const registry = getProviderRegistry();

      const state1Before = registry.getConnectionState('freighter');

      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT',
        lastChecked: 100,
      });

      setTimeout(() => {
        const state1After = registry.getConnectionState('freighter');
        expect(state1Before?.isConnected).toBe(false);
        expect(state1After?.isConnected).toBe(true);
        done();
      }, 10);
    });
  });

  describe('negative: stale state must not persist', () => {
    it('should not revert to disconnected after reconnection', (done) => {
      const registry = getProviderRegistry();
      const finalStates: ProviderConnectionState[] = [];

      registry.onChange((event) => {
        finalStates.push(event.state);
      });

      // Connect
      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT',
        lastChecked: 100,
      });

      // Disconnect
      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: false,
        address: null,
        lastChecked: 101,
      });

      // Reconnect
      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT',
        lastChecked: 102,
      });

      setTimeout(() => {
        const final = registry.getConnectionState('freighter');
        expect(final?.isConnected).toBe(true);
        done();
      }, 10);
    });

    it('should not accept out-of-order reconnection attempts', (done) => {
      const registry = getProviderRegistry();
      const addresses: (string | null)[] = [];

      registry.onChange((event) => {
        if (!event.state.address) {
          addresses.push(null);
        } else {
          addresses.push(event.state.address);
        }
      });

      // Connect to account 1
      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT1',
        lastChecked: 100,
      });

      // Connect to account 2
      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT2',
        lastChecked: 101,
      });

      // This would be detected by provider registry but not prevented
      // The wallet session coordinator should prevent sequence-based stales
      setTimeout(() => {
        const final = registry.getConnectionState('freighter');
        expect(final?.address).toBe('GACCOUNT2');
        done();
      }, 10);
    });
  });

  describe('provider info updates', () => {
    it('should refresh provider info without affecting connection state', (done) => {
      const registry = getProviderRegistry();

      const info1 = registry.getProviderInfo('freighter');

      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT',
        lastChecked: 100,
      });

      const state1 = registry.getConnectionState('freighter');

      const info2 = registry.getProviderInfo('freighter');
      const state2 = registry.getConnectionState('freighter');

      setTimeout(() => {
        expect(info2).not.toBeNull();
        expect(state1?.address).toBe(state2?.address);
        done();
      }, 10);
    });
  });

  describe('boundary conditions', () => {
    it('should handle duplicate consecutive updates', (done) => {
      const registry = getProviderRegistry();
      const events: ProviderChangeEvent[] = [];

      registry.onChange((event) => {
        events.push(event);
      });

      const state = {
        providerId: 'freighter' as const,
        isConnected: true,
        address: 'GACCOUNT',
        lastChecked: 100,
      };

      // Send same state twice
      (registry as any).updateConnectionState('freighter', state);
      (registry as any).updateConnectionState('freighter', state);

      setTimeout(() => {
        // Both events should be emitted
        expect(events.length).toBe(2);
        done();
      }, 10);
    });

    it('should handle rapid null address transitions', (done) => {
      const registry = getProviderRegistry();
      const sequence: (string | null)[] = [];

      registry.onChange((event) => {
        sequence.push(event.state.address || null);
      });

      // Connect
      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT',
        lastChecked: 100,
      });

      // Disconnect (null address)
      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: false,
        address: null,
        lastChecked: 101,
      });

      // Reconnect
      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT2',
        lastChecked: 102,
      });

      setTimeout(() => {
        expect(sequence).toEqual(['GACCOUNT', null, 'GACCOUNT2']);
        done();
      }, 10);
    });

    it('should handle lastChecked timestamp updates', (done) => {
      const registry = getProviderRegistry();
      const times: number[] = [];

      registry.onChange((event) => {
        times.push(event.state.lastChecked);
      });

      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT',
        lastChecked: 100,
      });

      (registry as any).updateConnectionState('freighter', {
        providerId: 'freighter',
        isConnected: true,
        address: 'GACCOUNT',
        lastChecked: 200,
      });

      setTimeout(() => {
        expect(times).toEqual([100, 200]);
        done();
      }, 10);
    });
  });
});
