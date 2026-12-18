# Delegated Access Expiry Calendar

## Overview

The Delegated Access Expiry Calendar provides a production-ready, explicit, and accessible workflow for managing temporary delegations of capabilities to organization members, delegates, or external parties.

This feature delivers:
- **Explicit state machine**: Active, scheduled, expired, and revoked states with deterministic computation
- **Secure boundaries**: Expired and revoked delegations never appear actionable
- **Calendar and list views**: Multiple presentation modes for different use cases
- **Comprehensive testing**: Synthetic fixtures, unit tests, and E2E tests
- **Accessibility first**: ARIA labels, keyboard navigation, and semantic HTML

## Architecture

### API Layer (`lib/api/delegated-access.ts`)

#### Types

**`DelegatedAccess`** — The core entity representing a time-bounded capability delegation:

```typescript
type DelegatedAccess = {
  id: string;
  organizationId: string;
  resourceType: DelegableResourceType;  // "organization", "member", "capability", etc.
  resourceId: string;
  capability: DelegableCapability;      // "READ", "WRITE", "APPROVE", "DELEGATE", etc.
  delegatee: string;                    // Wallet address of recipient
  delegatedBy: string;                  // Wallet address of delegator
  startsAt: string;                     // ISO 8601, inclusive
  expiresAt: string;                    // ISO 8601, exclusive
  createdAt: string;
  revokedAt?: string | null;
  revocationReason?: RevocationReason | null;
  notes?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
};
```

**`DelegationSummary`** — Computed view for calendar/list rendering:

```typescript
type DelegationSummary = {
  // ... all fields from DelegatedAccess ...
  state: "active" | "scheduled" | "expired" | "revoked";
  isRevoked: boolean;
  daysUntilExpiry: number | null;  // null if revoked or expired
};
```

#### Functions

- **`computeDelegationState(delegation)`** — Deterministic state computation from timestamps
- **`toDelegationSummary(delegation)`** — Converts API entity to display summary
- **`isDelegationActionable(delegation)`** — Checks if delegation can be revoked (security gate)
- **`deriveDelegationCapabilities(delegation, viewerWallet, viewerRole)`** — Conservative client-side capability check
- **Validation functions** — `validateDelegatedAccessRequest()`, `validateRevocationReason()`
- **Formatting functions** — `formatDelegationState()`, `formatCapability()`, `formatResourceType()`

#### HTTP Endpoints (Contract)

These endpoints are defined in the OpenAPI spec and ready for backend implementation:

```
GET  /organizations/{organizationId}/delegated-access
GET  /organizations/{organizationId}/delegated-access?filters...
GET  /organizations/{organizationId}/delegated-access/{delegationId}
POST /organizations/{organizationId}/delegated-access
POST /organizations/{organizationId}/delegated-access/{delegationId}/revoke
```

### React Components (`components/delegations/`)

#### `DelegatedAccessCalendar`

Main component for rendering delegations in calendar or list view:

```typescript
<DelegatedAccessCalendar
  organizationId={orgId}
  organizationName={orgName}
  token={token}
  view="list"  // or "calendar"
/>
```

**Features:**

- Automatic grouping by state (Active, Scheduled, Expiring Soon, Expired, Revoked)
- Color-coded sections (green for active, blue for scheduled, yellow for expiring, gray for expired/revoked)
- Revoke workflow with confirmation dialog
- Error handling and retry logic
- Responsive table layout
- Accessibility labels

**Security Guarantees:**

- Never shows revoke button for expired/revoked delegations
- Respects user role (OWNER/ADMIN vs MEMBER)
- Server-side authorization re-checked on mutations
- No local state extension of grants

## State Machine

```
                 ┌─────────────────────────────────────────────┐
                 │      CREATION (not shown to user)           │
                 └────────────────────┬────────────────────────┘
                                      │
                                      ▼
                    ┌──────────────────────────────────┐
                    │      SCHEDULED                   │
                    │  (startsAt in future)            │
                    └──────────────────────────────────┘
                           │            │
        (revoke via UI)     │            │ (time passes)
                 ┌──────────┘            └──────────────┐
                 ▼                                       ▼
         ┌─────────────────┐           ┌────────────────────────┐
         │   REVOKED       │           │   ACTIVE               │
         │ (not actionable)│           │ (Ready <= Now < Expiry)│
         └─────────────────┘           └────────────────────────┘
                 ▲                              │
                 │                              │
                 │      (revoke via UI)         │ (time passes, Now >= Expiry)
                 └──────────────────────────────┴────────────┐
                                                             ▼
                                        ┌────────────────────────────┐
                                        │  EXPIRED                   │
                                        │  (not actionable)          │
                                        └────────────────────────────┘
```

**Key Invariants:**

1. **Inclusive Start Boundary**: `now >= startsAt` → Active (not Scheduled)
2. **Exclusive Expiry Boundary**: `now >= expiresAt` → Expired (not Active)
3. **Revoked Takes Precedence**: If `revokedAt` is set, state is always "revoked"
4. **Never Un-revoke**: Once revoked, the delegation is permanent; no "restore" operation exists
5. **No Local Extension**: UI cannot extend expiresAt locally; must go through API

## Validation & Security

### Client-Side Validation

- Date range checks (start before expiry)
- Required field presence
- Format validation (Stellar addresses, ISO 8601 dates)
- Clock skew tolerance (5 minutes) for start dates

**Important**: Client validation is never a security boundary. Server must independently re-validate all mutations.

### Authorization

Client-side checks are conservative and informational only:

```typescript
deriveDelegationCapabilities(delegation, viewerWallet, viewerRole)
// Returns: { canRevoke: boolean, canDelegate: boolean, canView: boolean }
```

- **MEMBER** role: `canRevoke=false`, `canDelegate=false`, `canView=false` (unless creator/target)
- **ADMIN/OWNER** role: Can revoke active/scheduled delegations (not expired/revoked)
- **Creator/Delegator**: Can view delegations they created
- **Target/Delegatee**: Can view delegations granted to them

Server-side re-checks all mutations; buttons are hidden/disabled for UX only.

## Testing

### Unit Tests (`lib/api/__tests__/delegated-access.test.ts`)

Covers:
- State machine computation (all transitions)
- Boundary conditions (exact start/expiry times, millisecond precision)
- Validation (all error cases, clock skew tolerance)
- Capability derivation (all roles and scenarios)
- Formatting functions

**Test Categories:**

1. **Positive Cases**: Valid inputs, happy paths
2. **Negative Cases**: Invalid inputs, error handling
3. **Authorization**: Role-based access control
4. **Boundary**: Edge cases at time boundaries
5. **Regression**: Ensure fixes don't break related functionality

### Component Tests (`components/delegations/__tests__/delegated-access-calendar.test.tsx`)

Covers:
- Loading and error states
- Rendering by state (active, scheduled, expired, revoked)
- Revocation workflow and confirmation
- Authorization (action visibility by role)
- Accessibility (aria-labels, keyboard navigation)
- Session handling

### Fixtures (`lib/api/__tests__/delegated-access.fixtures.ts`)

Provides synthetic, privacy-safe test data:

- `mockActiveDelegation` — Currently active
- `mockScheduledDelegation` — Starts in future
- `mockExpiredDelegation` — Past expiry
- `mockRevokedDelegation` — Manually revoked
- `mockExpiringDelegation` — Expires in 3 days
- `mockDelegationWithMetadata` — With notes and project metadata

No production credentials, wallet secrets, or private proof data included.

## Usage Examples

### Display Delegations for an Organization

```typescript
import { DelegatedAccessCalendar } from "@/components/delegations/delegated-access-calendar";

export function OrganizationDelegationsPage({
  organizationId,
  organizationName,
  token,
}) {
  return (
    <DelegatedAccessCalendar
      organizationId={organizationId}
      organizationName={organizationName}
      token={token}
      view="list"
    />
  );
}
```

### Check if Delegation is Actionable

```typescript
import { isDelegationActionable } from "@/lib/api/delegated-access";

if (isDelegationActionable(delegation)) {
  // Show revoke button
}
```

### Compute Delegation State

```typescript
import { computeDelegationState } from "@/lib/api/delegated-access";

const state = computeDelegationState(delegation);
// "active", "scheduled", "expired", or "revoked"
```

### Derive User Capabilities

```typescript
import { deriveDelegationCapabilities } from "@/lib/api/delegated-access";

const caps = deriveDelegationCapabilities(
  delegation,
  viewerWalletAddress,
  viewerRole
);

if (caps.canRevoke) {
  // Show revoke UI
}
```

## Integration with Backend

### OpenAPI Spec

Add these endpoint definitions to `lib/api/openapi/earnproof-api.v1.json`:

```json
{
  "paths": {
    "/organizations/{organizationId}/delegated-access": {
      "get": {
        "tags": ["organizations"],
        "operationId": "listDelegatedAccess",
        "parameters": [
          { "name": "organizationId", "in": "path", "required": true, "schema": { "type": "string" } },
          { "name": "resourceType", "in": "query", "schema": { "type": "string" } },
          { "name": "state", "in": "query", "schema": { "type": "string" } }
        ],
        "responses": {
          "200": { "description": "Delegations", "content": { "application/json": { "schema": { "type": "array", "items": { "$ref": "#/components/schemas/DelegatedAccess" } } } } },
          "401": { "description": "Unauthorized" }
        }
      },
      "post": {
        "tags": ["organizations"],
        "operationId": "createDelegatedAccess",
        "requestBody": { "required": true, "content": { "application/json": { "schema": { "$ref": "#/components/schemas/CreateDelegatedAccessRequest" } } } },
        "responses": {
          "201": { "description": "Created", "content": { "application/json": { "schema": { "$ref": "#/components/schemas/DelegatedAccess" } } } }
        }
      }
    },
    "/organizations/{organizationId}/delegated-access/{delegationId}/revoke": {
      "post": {
        "tags": ["organizations"],
        "operationId": "revokeDelegatedAccess",
        "parameters": [
          { "name": "organizationId", "in": "path", "required": true, "schema": { "type": "string" } },
          { "name": "delegationId", "in": "path", "required": true, "schema": { "type": "string" } }
        ],
        "requestBody": { "required": true, "content": { "application/json": { "schema": { "$ref": "#/components/schemas/RevokeDelegatedAccessRequest" } } } },
        "responses": {
          "200": { "description": "Revoked", "content": { "application/json": { "schema": { "$ref": "#/components/schemas/DelegatedAccess" } } } }
        }
      }
    }
  }
}
```

### Error Handling

The API follows standard error normalization patterns:

- **400**: Validation error (invalid dates, missing fields)
- **401**: Unauthorized (invalid/expired token)
- **403**: Forbidden (insufficient permission to revoke)
- **404**: Delegation not found
- **409**: Conflict (already revoked, expired, etc.)
- **500**: Server error

See `lib/api/error-normalization.ts` for error handling.

## Performance Considerations

- Delegations are fetched once on mount; use React Query for automatic refetching
- State computation is O(1) per delegation
- Grouping by state is O(n) but negligible for typical org sizes
- Table virtualization can be added if delegations exceed 1000 items

## Accessibility

- Semantic HTML (`<table>`, `<button>`, `<dialog>`)
- ARIA labels for action buttons
- Keyboard navigation (Tab, Enter/Space for buttons)
- Color is not the only visual indicator (opacity, text labels)
- Error messages are associated with form fields

## Future Enhancements

1. **Calendar View**: Gantt-style timeline visualization
2. **Bulk Actions**: Revoke multiple delegations at once
3. **Delegation History**: Audit log of all past delegations
4. **Delegation Templates**: Pre-defined capability sets
5. **Delegation Notifications**: Alerts before expiry
6. **Conditional Delegations**: Revoke on specific conditions
7. **Delegation Chains**: Delegate with ability to sub-delegate

## Migration Path

The API layer is ready for backend integration with no breaking changes:

1. Backend implements `/organizations/{id}/delegated-access` endpoints
2. Add endpoint definitions to OpenAPI spec
3. Run `npm run generate:api-types` to auto-generate types
4. No frontend code changes required

## References

- **Issue**: #417 "Build delegated access expiry calendar"
- **Schema Version**: 1.0
- **Last Updated**: 2024-Q4
