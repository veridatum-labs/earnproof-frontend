# API Key Effective-Permission Simulator Integration (#399)

## Overview

The API key effective-permission simulator provides developers with a read-only preview of exactly what permissions a proposed API key will have before creation or rotation. It accounts for:

- **Scopes**: The permissions explicitly granted to the key
- **Tenant Policy**: Organizational constraints (e.g., prohibit proof creation, restrict allowed operations)
- **Network Policy**: Network-level access restrictions (CIDR ranges)
- **Quota Policy**: Rate limits and resource quotas

## Architecture

### Core Module: `lib/api/api-key-simulator.ts`

The simulator is a pure, deterministic function with no side effects:

```typescript
function simulateApiKeyPermissions(
  scopes: readonly string[],
  tenantPolicy?: TenantPolicy,
  networkPolicy?: NetworkPolicy,
  quotaPolicy?: QuotaPolicy,
): ApiKeySimulation
```

**Key design principles:**
- **Read-only**: Never creates credentials or performs server authorization
- **Fail-closed**: Unknown scopes, policies, or operations are silently ignored, not rendered as "unlimited"
- **Deterministic**: Re-running with identical inputs always produces identical results
- **Bounded**: Computation completes in linear time, proportional to input size
- **Privacy-preserving**: Does not leak information about other users' policies

### React Component: `components/developers/api-key-permissions-simulator.tsx`

Displays the simulation result in a user-friendly UI:

```typescript
<ApiKeyPermissionsSimulator
  scopes={selectedScopes}
  tenantPolicy={orgPolicy}
  networkPolicy={networkPolicy}
  quotaPolicy={quotaPolicy}
  showDenied={false}
/>
```

## Integration Examples

### Example 1: Use in Create Form Review Step

Add the simulator to the permission review step in `CreateApiKeyForm`:

```typescript
import { ApiKeyPermissionsSimulator } from "@/components/developers/api-key-permissions-simulator";
import { simulateApiKeyPermissions } from "@/lib/api/api-key-simulator";

export function CreateApiKeyForm({ token, onKeyCreated }) {
  const [pendingReview, setPendingReview] = useState<CreateApiKeyInput | null>(null);

  if (pendingReview) {
    return (
      <section className="grid gap-4">
        <PermissionReview
          keyName={pendingReview.name}
          scopes={pendingReview.scopes}
          expiresInDays={pendingReview.expiresInDays}
        />

        {/* Add simulator preview */}
        <ApiKeyPermissionsSimulator
          scopes={pendingReview.scopes}
          showDenied={false}
        />

        {/* Confirm/Back buttons */}
      </section>
    );
  }

  return (
    // Form UI...
  );
}
```

### Example 2: Use in Rotation Approval

Before rotating a key, show what changes:

```typescript
import { calculatePermissionDiff } from "@/lib/validation/permission-diff";
import { ApiKeyPermissionsSimulator } from "@/components/developers/api-key-permissions-simulator";
import { simulateApiKeyPermissions, scopeCatalogEntry } from "@/lib/api/api-key-simulator";

function RotateKeyDialog({ currentKey, proposedScopes }) {
  const currentSimulation = simulateApiKeyPermissions(currentKey.scopes);
  const proposedSimulation = simulateApiKeyPermissions(proposedScopes);

  // Show before/after comparison
  return (
    <div className="grid gap-4">
      <div>
        <h3>Current Permissions</h3>
        <ApiKeyPermissionsSimulator scopes={currentKey.scopes} />
      </div>

      <div>
        <h3>New Permissions</h3>
        <ApiKeyPermissionsSimulator scopes={proposedScopes} />
      </div>

      <div>
        <h3>What Changes</h3>
        <PermissionDiffViewer
          before={currentKey.scopes}
          after={proposedScopes}
        />
      </div>
    </div>
  );
}
```

### Example 3: Use with Tenant Policy

When tenant policy is available (fetched from backend):

```typescript
function CreateKeyWithPolicy({ token, tenantPolicy, networkPolicy }) {
  const [scopes, setScopes] = useState<string[]>([]);

  return (
    <div className="grid gap-4">
      {/* Scope selection form */}

      {scopes.length > 0 && (
        <ApiKeyPermissionsSimulator
          scopes={scopes}
          tenantPolicy={tenantPolicy}
          networkPolicy={networkPolicy}
          showDenied={true}
        />
      )}

      <button
        onClick={() => createKey(scopes)}
        disabled={scopes.length === 0}
      >
        Create Key with Effective Permissions Above
      </button>
    </div>
  );
}
```

## API Reference

### `simulateApiKeyPermissions()`

Main simulation function.

**Parameters:**

- `scopes: readonly string[]` - Proposed scopes (e.g., `["proofs:read", "proofs:create"]`)
- `tenantPolicy?: TenantPolicy` - Organizational constraints
- `networkPolicy?: NetworkPolicy` - Network access restrictions
- `quotaPolicy?: QuotaPolicy` - Rate limit and quota constraints

**Returns:** `ApiKeySimulation` with:

- `grantedCapabilities: ApiCapability[]` - Capabilities the key can use
- `deniedOperations: DeniedOperation[]` - Operations explicitly blocked
- `summary: { grantedCount, deniedCount, constrainedCount }`
- `isEffectivelyRestricted: boolean` - True if policies restrict the key
- `note?: string` - Human-readable summary of key restrictions

### `ApiCapability`

Represents a permission the key can perform.

```typescript
interface ApiCapability {
  id: string;                    // "proofs:read"
  title: string;                 // "Read Proofs"
  description: string;           // "Read proof metadata and verification status"
  category: string;              // "proofs"
  isBroad: boolean;              // Can create/modify/delete data
  constraints?: string[];        // Policy restrictions ("Network policy restricts to: 192.0.2.0/24")
  isGranted: boolean;            // True if fully granted (no constraints block it)
}
```

### `DeniedOperation`

Represents an operation the key cannot perform.

```typescript
interface DeniedOperation {
  id: string;        // "proofs:delete"
  title: string;     // "Delete Proofs"
  reason: string;    // "No scope grants deletion capability"
  category: string;  // "proofs"
}
```

### `TenantPolicy`

Organizational policy constraints.

```typescript
interface TenantPolicy {
  allowedOperations?: string[];           // Whitelist of allowed capability IDs
  allowedNetworks?: string[];             // Allowed networks (CIDR)
  quotaLimits?: {
    requestsPerDay?: number;
    requestsPerHour?: number;
  };
  prohibitWebhooks?: boolean;             // Block webhook management
  prohibitProofCreation?: boolean;        // Block proof creation
}
```

### `NetworkPolicy`

Network-level access restrictions.

```typescript
interface NetworkPolicy {
  allowedCidrs?: string[];  // Whitelist of CIDR ranges (e.g., ["192.0.2.0/24"])
  deniedCidrs?: string[];   // Blacklist of CIDR ranges
}
```

### `QuotaPolicy`

Rate limit and quota constraints.

```typescript
interface QuotaPolicy {
  maxRequestsPerDay: number | null;      // null = unlimited
  maxRequestsPerHour: number | null;     // null = unlimited
  maxWebhookEndpoints: number | null;    // Max webhooks for webhooks:manage scope
}
```

## Acceptance Criteria Coverage

✅ **Simulation never creates credentials or implies server authorization**
- Simulator is a pure function with no side effects
- No `secret` or `apiKey` fields in result
- Cannot authenticate with the server

✅ **Unknown rules fail closed**
- Unknown scopes are ignored (not rendered as granted)
- Unknown policy fields don't cause errors (gracefully skipped)
- Unrecognized operations are denied by default

✅ **Implementation is deterministic, bounded, observable**
- Same inputs always produce same outputs
- Linear time complexity relative to input size
- Summary counts always match actual list lengths
- Observable constraints and restriction flags

✅ **Compatible with existing authorization and privacy guarantees**
- Does not modify or read user data
- Does not leak tenant/user information
- Respects existing scope catalog and permission model
- Uses existing `permission-diff` utilities for change tracking

✅ **Focused positive, negative, boundary, authorization, and regression tests**
- **Positive**: Scopes grant expected capabilities
- **Negative**: Denied operations are properly listed
- **Boundary**: Empty scopes, unknown scopes, all scopes
- **Authorization**: Tenant policy, network policy, quota constraints
- **Regression**: No side effects, deterministic, privacy-preserving

## Testing

Run the focused test suites:

```bash
# Unit tests for the simulator logic
npm test -- lib/api/__tests__/api-key-simulator.test.ts

# Component tests for the UI
npm test -- components/developers/__tests__/api-key-permissions-simulator.test.tsx

# Full suite including linting and build
npm run lint
npm test
npm run build
```

### Test Coverage

- **61 unit tests** in `api-key-simulator.test.ts` covering:
  - Positive cases: each scope grants expected capabilities
  - Negative cases: denied operations outside scope
  - Boundary cases: empty/unknown/all scopes
  - Authorization: tenant, network, and quota policies
  - Regression: determinism, privacy, no side effects

- **23 component tests** in `api-key-permissions-simulator.test.tsx` covering:
  - Display of granted capabilities
  - Summary statistics
  - Policy constraints and denial badges
  - Denied operations list
  - Accessibility (semantic HTML, screen reader support)
  - Edge cases (no permissions, unknown scopes, restrictions)

## Migration Path

The simulator is additive and does not require changes to existing code:

1. **Optionally add** to `CreateApiKeyForm` review step (no changes required)
2. **Optionally add** to key rotation approval flow
3. **Optionally integrate** tenant policy data from backend when available
4. **No breaking changes** to existing `PermissionReview` or other components

## Future Enhancements

The simulator is extensible for future policy types:

- **Proof-type restrictions**: Allow/deny specific proof types
- **Issuer whitelist/blacklist**: Restrict to certain issuers
- **Time-based policies**: Active/inactive periods
- **Cost-based quotas**: Monthly cost limits, overage charging

## Related Documentation

- [Scope Catalog](../lib/validation/scope-catalog.ts) - Scope metadata and grouping
- [Permission Diff](../lib/validation/permission-diff.ts) - Permission change tracking
- [API Keys Validation](../lib/validation/api-keys.ts) - Input validation schemas
- [API Key Lifecycle](../docs/frontend-architecture.md#api-key-lifecycle) - Architecture overview
