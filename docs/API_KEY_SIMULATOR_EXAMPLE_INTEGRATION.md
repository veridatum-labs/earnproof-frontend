# API Key Simulator - Integration Example

This document shows how to optionally integrate the simulator into the existing `CreateApiKeyForm`.

## Option 1: Add Simulator to Review Step (Recommended)

Modify `components/developers/create-api-key-form.tsx` to include the simulator preview:

```typescript
"use client";

import { useCallback, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { createApiKey, type CreateApiKeyResponse } from "@/lib/api/keys";
import { type CreateApiKeyInput } from "@/lib/validation/api-keys";
import { scopeCatalogByCategory, hasBroadScope } from "@/lib/validation/scope-catalog";
import { PermissionReview } from "./permission-review";
import { ApiKeyPermissionsSimulator } from "./api-key-permissions-simulator"; // NEW

export function CreateApiKeyForm({
  token,
  onKeyCreated,
}: {
  token: string;
  onKeyCreated: (response: CreateApiKeyResponse) => void;
}) {
  // ... existing state and hooks ...

  if (pendingReview) {
    return (
      <section className="grid gap-4 rounded-lg border border-white/10 bg-white/[0.04] p-5">
        <div>
          <h2 className="text-xl font-semibold text-white">Review permissions</h2>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            Confirm this is exactly what you want to grant before the key is created.
          </p>
        </div>

        <PermissionReview
          keyName={pendingReview.name}
          scopes={pendingReview.scopes}
          expiresInDays={pendingReview.expiresInDays}
        />

        {/* NEW: Add simulator to show effective permissions */}
        <div className="rounded-lg border border-cyan-300/20 bg-cyan-300/5 p-4">
          <h3 className="mb-3 text-sm font-semibold text-cyan-200">Effective Permissions</h3>
          <ApiKeyPermissionsSimulator
            scopes={pendingReview.scopes}
            showDenied={false}
          />
        </div>

        {error && (
          <div className="rounded-md border border-rose-300/30 bg-rose-300/10 p-3">
            <p className="text-sm text-rose-200" role="alert">
              {error}
            </p>
          </div>
        )}

        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => setPendingReview(null)}
            disabled={isSubmitting}
            className="h-10 rounded-md border border-white/15 px-4 text-xs font-semibold text-white disabled:opacity-50 hover:bg-white/5 transition"
          >
            Back
          </button>
          <button
            type="button"
            onClick={confirmCreate}
            disabled={isSubmitting}
            className="h-10 rounded-md bg-cyan-300 px-4 text-xs font-semibold text-slate-950 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-cyan-200 transition"
          >
            {isSubmitting ? "Creating..." : "Create API Key"}
          </button>
        </div>
      </section>
    );
  }

  // ... rest of form unchanged ...
}
```

**Benefits:**
- Developers see exact effective permissions before confirming
- Works with existing `PermissionReview` component
- No breaking changes
- Zero additional props or configuration needed

## Option 2: Add with Organization Policy (Future-Ready)

When tenant/organization policy data is available:

```typescript
import { ApiKeyPermissionsSimulator } from "./api-key-permissions-simulator";
import { TenantPolicy } from "@/lib/api/api-key-simulator";

// In a future version when policy data is fetched:
interface CreateApiKeyFormProps {
  token: string;
  onKeyCreated: (response: CreateApiKeyResponse) => void;
  tenantPolicy?: TenantPolicy; // Optional future prop
}

export function CreateApiKeyForm({
  token,
  onKeyCreated,
  tenantPolicy,
}: CreateApiKeyFormProps) {
  // ... existing code ...

  if (pendingReview) {
    return (
      <section className="grid gap-4 rounded-lg border border-white/10 bg-white/[0.04] p-5">
        {/* ... existing review UI ... */}

        {/* Show simulator with policy constraints */}
        <ApiKeyPermissionsSimulator
          scopes={pendingReview.scopes}
          tenantPolicy={tenantPolicy}
          showDenied={false}
        />

        {/* ... rest of form ... */}
      </section>
    );
  }

  // ... rest unchanged ...
}
```

## Option 3: Standalone Usage in Other Flows

Use the simulator independently for key rotation or other approval flows:

```typescript
import { simulateApiKeyPermissions } from "@/lib/api/api-key-simulator";
import { ApiKeyPermissionsSimulator } from "@/components/developers/api-key-permissions-simulator";

// In a rotation approval component
function ApproveKeyRotation({ currentScopes, proposedScopes }) {
  const currentSim = simulateApiKeyPermissions(currentScopes);
  const proposedSim = simulateApiKeyPermissions(proposedScopes);

  return (
    <div className="grid gap-6">
      <div>
        <h3>Current Permissions</h3>
        <ApiKeyPermissionsSimulator scopes={currentScopes} />
      </div>

      <div className="border-t pt-6">
        <h3>New Permissions After Rotation</h3>
        <ApiKeyPermissionsSimulator scopes={proposedScopes} />
      </div>

      {currentSim.grantedCapabilities.length !==
        proposedSim.grantedCapabilities.length && (
        <div className="rounded-md border border-amber-300/30 bg-amber-300/10 p-3">
          <p className="text-sm text-amber-200">
            ⚠ Rotation will change permissions.
            {proposedSim.grantedCapabilities.length <
            currentSim.grantedCapabilities.length && (
              <span>
                {" "}
                Integrations using removed scopes may break.
              </span>
            )}
          </p>
        </div>
      )}

      <button onClick={() => approveRotation(proposedScopes)}>
        Approve Rotation
      </button>
    </div>
  );
}
```

## Usage Without Props (Minimal)

The simulator works with just scopes and no policy data:

```typescript
<ApiKeyPermissionsSimulator scopes={["proofs:read", "verification:read"]} />
```

Shows:
- ✅ Granted capabilities by scope
- ✅ Broad permission badges
- ✅ Denied operations (if `showDenied={true}`)
- ✅ Summary statistics

## Usage With All Props (Advanced)

When complete policy context is available:

```typescript
<ApiKeyPermissionsSimulator
  scopes={["proofs:read", "proofs:create"]}
  tenantPolicy={{
    prohibitProofCreation: true,
    allowedOperations: ["proofs:read"],
  }}
  networkPolicy={{
    allowedCidrs: ["192.0.2.0/24", "198.51.100.0/24"],
  }}
  quotaPolicy={{
    maxRequestsPerDay: 10000,
    maxRequestsPerHour: 1000,
    maxWebhookEndpoints: 50,
  }}
  showDenied={true}
/>
```

Shows:
- ✅ Granted capabilities with constraints
- ✅ Denied capabilities (marked with "Denied" badge)
- ✅ Network and quota constraints
- ✅ Restriction warning
- ✅ Denied operations list

## No Breaking Changes

The simulator is **entirely optional** and **additive**:

1. Existing `CreateApiKeyForm` works without it
2. No changes to `PermissionReview` or other components
3. No new required props or configuration
4. Can be integrated incrementally

## Testing the Integration

After adding to `CreateApiKeyForm`:

```bash
# Component tests
npm test -- components/developers/__tests__/create-api-key-form.test.tsx

# Full test suite
npm test

# Linting
npm run lint

# Build
npm run build
```

The existing tests for `CreateApiKeyForm` will continue to pass. The new simulator component has its own comprehensive test suite.

## Rollout Strategy

**Phase 1: Add simulator component (non-blocking)**
- Deploy the new `ApiKeyPermissionsSimulator` component
- No changes to existing flows
- Developers can opt-in to using it

**Phase 2: Integrate into create form (optional enhancement)**
- Add simulator to `CreateApiKeyForm` review step
- Provides additional context, doesn't change behavior
- Requires no backend changes

**Phase 3: Add policy support (future)**
- When tenant/org policy data becomes available
- Pass `tenantPolicy` prop to simulator
- Shows realistic permission constraints

## Questions?

For questions about:
- **Simulator logic**: See `lib/api/api-key-simulator.ts`
- **Component API**: See `components/developers/api-key-permissions-simulator.tsx`
- **Test coverage**: See the test files (`*.test.ts`/`*.test.tsx`)
- **Full documentation**: See `docs/API_KEY_SIMULATOR_INTEGRATION.md`
