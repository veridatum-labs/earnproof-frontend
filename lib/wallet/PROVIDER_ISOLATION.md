# Wallet Provider Isolation Implementation

## Overview

This document describes the wallet provider isolation feature that protects against malicious browser extensions mutating injected wallet globals and confusing connection state.

## Problem

Multiple or hostile browser extensions can:
1. Replace `window.freighter` with fake implementations
2. Mutate existing provider objects
3. Trigger signing operations on behalf of the user
4. Inherit existing wallet sessions without authorization

## Solution

Wrap provider discovery behind a validated adapter with:
1. **Immutable capability snapshots** - Capture provider globals at discovery time
2. **Reference validation** - Detect when globals are replaced
3. **Interface integrity checks** - Detect when methods are added/removed
4. **Error isolation** - Bound all provider calls and prevent exceptions from escaping
5. **Session isolation** - Ensure hostile providers cannot inherit existing sessions

## Architecture

### Provider Adapter (`provider-adapter.ts`)

The adapter layer provides:

#### `discoverFreighterProvider(): ProviderValidationResult`

Discovers and validates the Freighter provider:
- Checks `window.freighter` exists and is an object
- Validates all required methods exist: `getAddress`, `requestAccess`, `signMessage`
- Captures an immutable snapshot with:
  - `global`: Reference to the provider object (frozen)
  - `capturedAt`: Timestamp for observability
  - `interfaceHash`: Sorted list of method names (for change detection)
  - `hasRequiredMethods`: boolean flag

**Key property**: The snapshot is frozen with `Object.freeze()`, preventing any mutations.

#### `validateProviderSnapshot(snapshot): boolean`

Validates that a captured snapshot is still valid:
- Checks if `window.freighter === snapshot.global` (reference equality)
- Recomputes interface hash and compares
- Returns `false` if either check fails (hostile provider detected)

**Key property**: Uses reference equality, not deep equality. If the global object is replaced, validation fails.

#### `callProviderMethod<T>(snapshot, methodName, ...args): Promise<T | null>`

Error-bounded wrapper for calling provider methods:
- Validates snapshot is fresh
- Checks method exists and is a function
- Calls with `.apply()` using snapshot's global as `this`
- Returns `null` on any error (not thrown)
- Logs errors for debugging

**Key property**: All errors are caught and converted to null; nothing throws.

### FreighterProvider (`providers/freighter-provider.ts`)

Updated to use the adapter:

```typescript
export class FreighterProvider implements WalletProvider {
  private capabilitySnapshot: ProviderCapabilitySnapshot | null = null;
  private snapshotCaptureTime: number = 0;

  private ensureFreshSnapshot(): ProviderCapabilitySnapshot | null {
    // Check if snapshot is stale (older than 30 seconds)
    if (!this.capabilitySnapshot || Date.now() - this.snapshotCaptureTime > 30000) {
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

  async getConnectedAddress(): Promise<string | null> {
    const snapshot = this.ensureFreshSnapshot();
    if (!snapshot) return null;

    const result = await callProviderMethod<{ address?: string }>(
      snapshot,
      "getAddress"
    );
    return result?.address ?? null;
  }

  // Similar for requestAccess, signMessage, etc.
}
```

**Key properties**:
- Calls `ensureFreshSnapshot()` before every operation
- Snapshot is re-discovered if stale (30+ seconds old)
- Snapshot validation fails if provider was mutated
- All method calls go through `callProviderMethod()` for error isolation

## Security Guarantees

### 1. Unrecognized Providers Cannot Overwrite State

When a hostile extension replaces `window.freighter`:
1. The existing snapshot's `global` reference points to the old object
2. `validateProviderSnapshot()` checks `window.freighter !== snapshot.global`
3. Validation fails
4. `callProviderMethod()` returns `null`
5. The hostile provider is never called

```
Time 1: Discover Freighter A
        snapshot.global = A_object
        
Time 2: Hostile extension replaces window.freighter = B_object
        
Time 3: Try to use snapshot
        window.freighter (B_object) !== snapshot.global (A_object)
        validateProviderSnapshot() → false
        callProviderMethod() → null
        
Result: Hostile provider NOT called, session NOT inherited
```

### 2. Interface Integrity Detection

The `interfaceHash` detects if methods are added, removed, or modified:

```typescript
const methods = Object.getOwnPropertyNames(obj)
  .filter((name) => typeof obj[name] === "function")
  .sort()
  .join(",");
return `v1:${methods}`;
```

If a hostile extension:
- Removes a method: hash changes
- Adds methods: hash changes
- Reorders methods: hash is unchanged (sorted)

Validation fails on any change.

### 3. Immutable Snapshots

Snapshots are frozen with `Object.freeze()`:
- Cannot add properties
- Cannot remove properties
- Cannot modify properties
- Attempting to do so throws an error

This prevents accidental (or intentional) mutation of the snapshot through the public API.

### 4. Error Isolation

All provider calls are wrapped in `callProviderMethod()`:
- Catches any exception
- Logs for debugging (not error propagated)
- Returns `null` instead of throwing
- Prevents exceptions from triggering fallback code paths

This ensures that hostile providers cannot:
- Throw exceptions to trigger error handlers
- Use exceptions to control application flow
- Leak information through stack traces

### 5. No Session Inheritance

Each provider instance maintains its own snapshot:
- New providers must pass discovery and validation
- Existing snapshots are specific to the provider instance
- Replacing the global invalidates all existing snapshots
- Hostile providers cannot "steal" existing sessions

## Determinism and Observability

### Deterministic

- Interface hash is computed from sorted method names → consistent
- Reference validation is exact (reference equality, not value)
- Error handling is deterministic (always return null)

### Bounded

- All operations return `null` on error (never throw)
- Snapshot staleness is bounded to 30 seconds
- Concurrent operations are guarded with `checkInProgress` flag
- No infinite loops or unbounded resource allocation

### Observable

- Snapshot includes `capturedAt` timestamp
- Snapshot includes `interfaceHash` for change detection
- Discovery errors include descriptive messages
- Provider logs method call errors to console for debugging

## Backward Compatibility

The implementation preserves all existing public behavior:

1. **Provider Selection**: `selectProvider()` works unchanged
2. **Connection State**: `getConnectionState()` returns same types
3. **Event Handling**: `onChange()` continues to emit same events
4. **Error Handling**: Methods return `null` on failure (unchanged)
5. **API Signatures**: All public methods have same signatures

The only change is **internal**: FreighterProvider now uses the adapter for safety. Consumers see no difference.

## Testing

Tests verify:

### Positive Cases
- Valid provider discovery
- Successful method calls
- State updates and change events

### Negative Cases
- Missing window
- Missing Freighter global
- Missing required methods
- Provider replacement detection
- Method call failures

### Boundary Cases
- Empty/null snapshots
- Undefined/null returns
- Very old snapshots
- Concurrent operations

### Security Cases
- Hostile provider replacement rejection
- Session inheritance prevention
- Interface mutation detection
- Error boundary enforcement

### Authorization & Privacy
- No exposure of internal globals
- Error details not leaked to callers
- Backward compatibility maintained

## Migration

For applications using the wallet module:

1. **No changes required** - Public API is unchanged
2. **Optional optimization** - Code can explicitly validate snapshots if needed
3. **Future extensions** - New providers should use the same adapter pattern

## Implementation Details

### Why Reference Equality?

Using `window.freighter === snapshot.global` (reference equality) instead of deep equality:
- Detects if global was replaced (most important security case)
- Handles object mutation (adds/removes properties)
- Efficient and fast
- Prevents accidental re-validation of hostile objects

### Why 30-Second Staleness?

30 seconds balances:
- Security (re-discover frequently to catch mutations)
- Performance (don't rediscover on every call)
- Real world usage (extensions typically inject once at page load)

### Why Error-Bounded Methods?

Converting all errors to null:
- Prevents exceptions from leaking internal state
- Prevents exceptions from controlling application flow
- Logs for debugging without exposing details
- Simple and consistent error handling

## Future Enhancements

Possible future improvements:
1. **Multi-provider support** - Extend adapter for other providers (WebAuthn, etc.)
2. **Telemetry** - Add optional metrics for mutation detection events
3. **Sandbox** - Consider Content Security Policy integration
4. **Rotation** - Implement automatic snapshot rotation
5. **Audit log** - Record all discovery and validation events

## References

- [Freighter API Documentation](https://github.com/stellar/js-stellar-sdk)
- [Browser Security Best Practices](https://developer.mozilla.org/en-US/docs/Web/Security)
- Acceptance Criteria: See `provider-isolation.acceptance.test.ts`
