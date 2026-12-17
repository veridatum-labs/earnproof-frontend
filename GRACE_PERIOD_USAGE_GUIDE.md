# Grace Period Usage Guide

## Quick Start

The decommission grace period feature is automatically integrated into the existing contract migration system. No changes needed for most use cases.

### Display Grace Period Banner

```typescript
import { ContractMigrationStatusBanner } from "@/components/common/contract-migration-banner";

export function MyLayout() {
  return (
    <>
      {/* Automatically fetches and displays migration status with grace period info */}
      <ContractMigrationStatusBanner />
      {/* ... rest of layout ... */}
    </>
  );
}
```

The banner now automatically displays:
- Grace period countdown ("2 days, 3 hours remaining")
- Action summary ("Export your data before grace period expires")
- Successor readiness indicator ("✓ Verified successor is ready")
- Terminal state warning (after grace period expires)

### Check Permitted Operations

```typescript
import { getPermittedActions } from "@/lib/api/contract-migration";
import type { ContractMigrationStatus } from "@/lib/api/contract-migration";

function MyComponent({ status }: { status: ContractMigrationStatus | null }) {
  const actions = getPermittedActions(status);
  
  return (
    <div>
      {/* Export is available during grace period */}
      {actions.canExport && (
        <button onClick={() => exportData()}>
          Export Data
        </button>
      )}
      
      {/* Writes are always blocked in decommissioned phase */}
      {!actions.canWrite && (
        <p className="text-amber-200">{actions.actionSummary}</p>
      )}
    </div>
  );
}
```

### Check Grace Period Status

```typescript
import {
  getRemainingGracePeriodMs,
  isInGracePeriod,
  isTerminal,
  getDecommissionCountdown,
} from "@/lib/api/contract-migration";

function MyComponent({ status }: { status: ContractMigrationStatus | null }) {
  if (isInGracePeriod(status)) {
    const remaining = getRemainingGracePeriodMs(status);
    const countdown = getDecommissionCountdown(status);
    
    return (
      <div className="alert alert-warning">
        <p>Grace period expires in: {countdown}</p>
        <p>Remaining: {remaining} milliseconds</p>
      </div>
    );
  }
  
  if (isTerminal(status)) {
    return (
      <div className="alert alert-danger">
        This contract is fully decommissioned and no longer accessible.
      </div>
    );
  }
  
  return null;
}
```

### Check Successor Readiness

```typescript
import { getSuccessorReadiness } from "@/lib/api/contract-migration";

function SuccessorIndicator({ status }: { status: ContractMigrationStatus | null }) {
  const successor = getSuccessorReadiness(status);
  
  return (
    <div>
      {successor.isReady && (
        <div className="alert alert-success">
          ✓ {successor.statusMessage}
          <a href="/migration-guide">Start Migration</a>
        </div>
      )}
      
      {successor.isAvailable && !successor.isVerified && (
        <div className="alert alert-warning">
          ⚠ {successor.statusMessage}
        </div>
      )}
      
      {!successor.isAvailable && (
        <p>{successor.statusMessage}</p>
      )}
    </div>
  );
}
```

## API Reference

### Core Functions

#### `getRemainingGracePeriodMs(status, now?): number | null`
Returns remaining grace period in milliseconds, or `null` if:
- No grace period configured
- Grace period has expired
- Status is not in decommissioned phase

```typescript
const remaining = getRemainingGracePeriodMs(status);
if (remaining && remaining < 1 * 24 * 60 * 60 * 1000) {
  // Less than 1 day remaining
  showUrgentNotice();
}
```

#### `isInGracePeriod(status, now?): boolean`
Quick check: is the contract currently in an active grace period?

```typescript
if (isInGracePeriod(status)) {
  enableDataExport();
}
```

#### `isTerminal(status, now?): boolean`
Check if contract has exited grace period (fully decommissioned, unrecoverable).

```typescript
if (isTerminal(status)) {
  hideAccessControls();
  showArchiveOnlyMessage();
}
```

#### `getDecommissionCountdown(status, now?): string | null`
Human-readable countdown or `null` if no active grace period.

Returns formats like:
- "2 days, 3 hours remaining"
- "5 hours, 30 minutes remaining"
- "45 minutes remaining"
- "Less than 1 minute remaining"

```typescript
const countdown = getDecommissionCountdown(status);
<p>Grace period: {countdown}</p>
```

#### `getPermittedActions(status): PermittedActions`
Comprehensive action permission summary.

```typescript
interface PermittedActions {
  canRead: boolean;      // Always true except in terminal state
  canWrite: boolean;     // False in decommissioned/replaced phases
  canExport: boolean;    // True during grace period, false in terminal state
  actionSummary: string; // User-facing guidance
}
```

```typescript
const actions = getPermittedActions(status);
console.log(actions.actionSummary);
// Output during grace period:
// "Export your data and migrate to the successor contract before the grace period expires."
// Output after expiry:
// "Grace period has expired. This contract is fully decommissioned and no longer accessible."
```

#### `getSuccessorReadiness(status): SuccessorReadiness`
Check if successor contract is ready for migration.

```typescript
interface SuccessorReadiness {
  isAvailable: boolean;  // Successor is listed
  isVerified: boolean;   // Backend verified it
  isReady: boolean;      // Safe to migrate to
  statusMessage: string; // User-facing explanation
}
```

```typescript
const readiness = getSuccessorReadiness(status);
if (readiness.isReady) {
  showMigrationButton();
} else if (readiness.isAvailable && !readiness.isVerified) {
  showWarning("Successor not verified by backend");
}
```

### Utility Functions

#### `parseIso8601Date(value, now?): number | null`
Parse ISO-8601 timestamp with tamper protection.

```typescript
const deadline = parseIso8601Date(status.gracePeriodEndsAt);
if (deadline) {
  const daysUntil = Math.ceil((deadline - Date.now()) / (24 * 60 * 60 * 1000));
  showNotice(`${daysUntil} days until decommission`);
}
```

## Real-Time Countdown Display

The `ContractMigrationBanner` component automatically updates the countdown every second:

```typescript
export function ContractMigrationBanner({
  status,
  successorTrustAllowed = true,
}: ContractMigrationBannerProps) {
  // Countdown updates automatically via useEffect + setInterval
  // No manual polling needed
}
```

For custom countdown displays, implement your own interval:

```typescript
function CustomCountdown({ status }: { status: ContractMigrationStatus | null }) {
  const [countdown, setCountdown] = useState<string | null>(null);

  useEffect(() => {
    if (!status?.phase === "decommissioned") return;

    // Update every second
    const interval = setInterval(() => {
      const { getDecommissionCountdown } = require("@/lib/api/contract-migration");
      setCountdown(getDecommissionCountdown(status));
    }, 1000);

    return () => clearInterval(interval);
  }, [status]);

  return countdown ? <p>⏱️ {countdown}</p> : null;
}
```

## Testing

All grace period functions accept an explicit `now` parameter for deterministic testing:

```typescript
import {
  getRemainingGracePeriodMs,
  isInGracePeriod,
  getDecommissionCountdown,
  type ContractMigrationStatus,
} from "@/lib/api/contract-migration";

function testGracePeriod() {
  const now = Date.now();
  const tomorrowAtNoon = new Date(now + 24 * 60 * 60 * 1000);
  
  const status: ContractMigrationStatus = {
    schemaVersion: 1,
    network: "testnet",
    currentContractId: "C" + "A".repeat(55),
    phase: "decommissioned",
    gracePeriodEndsAt: tomorrowAtNoon.toISOString(),
  };

  // Test at exact time
  expect(isInGracePeriod(status, now)).toBe(true);
  expect(getDecommissionCountdown(status, now)).toMatch(/1 day remaining/);

  // Test after grace period expires
  const afterExpiry = now + 25 * 60 * 60 * 1000;
  expect(isInGracePeriod(status, afterExpiry)).toBe(false);
  expect(getRemainingGracePeriodMs(status, afterExpiry)).toBeNull();
}
```

## Fail-Closed Guarantees

The implementation maintains strict fail-closed security:

```typescript
// Clock-skew protection: future dates rejected
const farFuture = new Date(Date.now() + 10 * 60 * 1000).toISOString();
getRemainingGracePeriodMs({
  phase: "decommissioned",
  gracePeriodEndsAt: farFuture,
}); // Returns null, not an extended grace period

// Writes always blocked during decommission
getPermittedActions({
  phase: "decommissioned",
  gracePeriodEndsAt: futureDateString,
}).canWrite; // Always false, regardless of grace period

// Unsupported documents fail safely
getPermittedActions({
  phase: "decommissioned",
  schemaVersion: 999, // Wrong version
}).canWrite; // Still false
```

## Migration from Older Versions

If you're using an older version without grace periods:

1. No code changes required — grace period features are additive
2. Status documents without `gracePeriodEndsAt` work unchanged
3. Existing phase handling (stable, preparing, migrating, replaced) unchanged
4. When backend adds grace periods, UI automatically shows countdowns

```typescript
// Old code continues to work
const copy = migrationBannerCopy(status);
<ContractMigrationBanner status={status} />

// Now automatically includes countdown and action summary
// if status.gracePeriodEndsAt is present
```

## Troubleshooting

### Countdown not updating
- Ensure `ContractMigrationStatusBanner` is mounted (not `ContractMigrationBanner` with static status)
- Check browser console for interval-related errors
- Verify `status?.phase === "decommissioned"` and grace period not expired

### Grace period not shown
- Check that `status.gracePeriodEndsAt` is a valid ISO-8601 string
- Verify status is from current network (not cross-network document)
- Ensure grace period hasn't expired

### "Successor not ready" message
- Check that successor is `verified: true` in status document
- Verify successor contract ID is valid Stellar contract format
- Ensure migration guide URL is HTTPS without credentials

## Support

For issues or questions:
1. Check test cases in `lib/api/__tests__/contract-migration.test.ts`
2. Review JSDoc comments in `lib/api/contract-migration.ts`
3. See `DECOMMISSION_GRACE_PERIODS.md` for implementation details
