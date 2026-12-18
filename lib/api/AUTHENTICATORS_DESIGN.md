# Passkey Authenticator Inventory and Trust Viewer

## Overview

The authenticator inventory and trust viewer provides users with an explicit, accessible, and evidence-backed workflow for managing registered authenticators (passkeys, security keys, biometrics). The system displays:

- Registered authenticators with metadata
- Attestation trust status
- Creation and last-use timestamps
- Backup eligibility and recovery capability
- Revocation controls with deterministic fail-closed semantics
- Authorization and boundary guarantees

## Security Properties

### Secrets and Raw Attestations Never Exposed

- **Private keys**: Never included in API responses or UI
- **Raw attestation statements**: Never transmitted or displayed
- **Credential ID**: Always opaque (hashed/encoded), never raw bytes
- **Verification**: Use only the opaque `credentialId` for auditing and tracking

**Implementation**:
```typescript
// ✓ CORRECT: Opaque credential ID
export type AuthenticatorRecord = {
  credentialId: string; // Opaque, never raw bytes
};

// ✗ WRONG: Raw bytes, PII, or secrets
// credentialId: Uint8Array;
// privateKey: string;
// rawAttestation: string;
```

### Stale Revocation Attempts Fail Closed

Revoking an authenticator that no longer exists or has already been revoked is deterministic:

- **404 (Not Found)**: The authenticator does not exist or is already revoked. The operation fails with an ApiError.
- **Idempotent success**: If the same authenticator is revoked twice, both succeed but with different request IDs.
- **Never silently succeeds**: A 404 is never masked or treated as success.

**Behavior**:
```typescript
// First revocation
revokeAuthenticator("auth-1", signal);
// → 200 OK, { success: true, requestId: "req-1", revokedAt: "..." }

// Second revocation (concurrent or immediate)
revokeAuthenticator("auth-1", signal);
// → 200 OK, { success: true, requestId: "req-2", revokedAt: "..." }
// (Idempotent: same timestamp and reason, different requestId for audit)

// Stale reference (client has obsolete ID)
revokeAuthenticator("stale-id", signal);
// → 404 Not Found
// → Throws ApiError, never succeeds silently
```

### Authorization Failures Bubble Up

Authorization errors (401 Unauthorized, 403 Forbidden) are never masked or retried:

- **401**: User session is invalid or expired. Operation fails immediately.
- **403**: User lacks permission to revoke or view this authenticator. Operation fails immediately.
- **Never retried**: These errors bubble to the caller for user-facing error handling.

**Behavior**:
```typescript
// User is not authenticated
revokeAuthenticator("auth-1", signal);
// → 401 Unauthorized → ApiError

// User is authenticated but lacks permission
revokeAuthenticator("other-user-auth", signal);
// → 403 Forbidden → ApiError
```

## API Contracts

### `getAuthenticators(signal: AbortSignal): Promise<AuthenticatorList>`

Fetch all authenticators for the current user.

**Request**:
```
GET /auth/authenticators
Authorization: Bearer {token}
```

**Response** (200 OK):
```typescript
{
  userId: "user-123",
  authenticators: [
    {
      id: "auth-1",
      name: "iPhone 15 Pro",
      type: "passkey",
      attestationTrust: "TRUSTED",
      revocation: { isRevoked: false },
      backupEligibility: "AVAILABLE",
      usage: {
        createdAt: "2024-01-01T00:00:00Z",
        lastUsedAt: "2024-01-15T10:30:00Z",
        usageCount: 42
      },
      credentialId: "cred-opaque-id"
    }
  ],
  totalCount: 1,
  retrievedAt: "2024-01-20T12:00:00Z"
}
```

**Error Cases**:
- **401**: User not authenticated
- **403**: User lacks permission to view authenticators
- **500**: Server error

**Behavior**:
- Returns all authenticators including revoked ones
- Secrets and raw attestations are never included
- Results are sorted by `lastUsedAt` descending (most recent first)

---

### `getAuthenticator(id: string, signal: AbortSignal): Promise<AuthenticatorRecord>`

Fetch a single authenticator by ID.

**Request**:
```
GET /auth/authenticators/{id}
Authorization: Bearer {token}
```

**Response** (200 OK):
```typescript
{
  id: "auth-1",
  name: "iPhone 15 Pro",
  type: "passkey",
  attestationTrust: "TRUSTED",
  revocation: { isRevoked: false },
  backupEligibility: "AVAILABLE",
  usage: {
    createdAt: "2024-01-01T00:00:00Z",
    lastUsedAt: "2024-01-15T10:30:00Z",
    usageCount: 42
  },
  credentialId: "cred-opaque-id",
  aaguid: "00000000-0000-0000-0000-000000000000"
}
```

**Error Cases**:
- **401**: User not authenticated
- **403**: User lacks permission to view this authenticator
- **404**: Authenticator not found (may already be revoked)
- **500**: Server error

**Behavior**:
- 404 is used both for non-existent and revoked authenticators
- URL parameter is always URI-encoded (e.g., `auth/special` → `auth%2Fspecial`)

---

### `revokeAuthenticator(id: string, signal: AbortSignal): Promise<AuthenticatorRevocationResult>`

Revoke an authenticator, preventing future authentication with this credential.

**Request**:
```
POST /auth/authenticators/{id}/revoke
Authorization: Bearer {token}
Content-Length: 0
```

**Response** (200 OK):
```typescript
{
  authenticatorId: "auth-1",
  success: true,
  revokedAt: "2024-01-20T12:00:00Z",
  requestId: "req-12345-abcde"
}
```

**Error Cases**:
- **401**: User not authenticated
- **403**: User lacks permission to revoke this authenticator
- **404**: Authenticator not found (stale state) — revocation fails closed
- **409 Conflict**: Concurrent revocation detected (use requestId to deduplicate)
- **500**: Server error

**Behavior**:

1. **Idempotency**:
   - Each revocation is assigned a unique `requestId`
   - Revoking an already-revoked authenticator succeeds with the same timestamp but a new requestId
   - Concurrent revocation attempts are detected and deduplicated via `requestId`

2. **Fail-Closed on Stale State**:
   - If the authenticator does not exist (404), the operation fails with an error
   - Never masks 404 as success
   - Client must handle the error and retry or notify the user

3. **Request ID for Audit**:
   - Each revocation receives a unique `requestId` for idempotency and audit
   - Clients should log the `requestId` for debugging and compliance
   - Replay attacks are prevented by tracking `requestId` server-side

4. **Timestamp Monotonicity**:
   - `revokedAt` is server-generated and never earlier than the current time
   - Multiple revocations of the same authenticator have the same timestamp (idempotent)

---

### `updateAuthenticatorName(id: string, name: string, signal: AbortSignal): Promise<AuthenticatorRecord>`

Update the display name of an authenticator.

**Request**:
```
PATCH /auth/authenticators/{id}/name
Authorization: Bearer {token}
Content-Type: application/json

{ "name": "iPhone 15 Pro (New Name)" }
```

**Response** (200 OK):
```typescript
{
  id: "auth-1",
  name: "iPhone 15 Pro (New Name)",
  type: "passkey",
  attestationTrust: "TRUSTED",
  revocation: { isRevoked: false },
  backupEligibility: "AVAILABLE",
  usage: {
    createdAt: "2024-01-01T00:00:00Z",
    lastUsedAt: "2024-01-15T10:30:00Z",
    usageCount: 42
  },
  credentialId: "cred-opaque-id"
}
```

**Error Cases**:
- **400**: Name is empty or exceeds maximum length (e.g., 128 characters)
- **401**: User not authenticated
- **403**: User lacks permission to update this authenticator
- **404**: Authenticator not found (stale state)
- **500**: Server error

**Behavior**:
- Only the display `name` can be updated
- All other fields (trust, revocation, usage metadata) are immutable from the client perspective
- Validation is performed server-side; client-side validation is for UX only
- Fails closed on 404 (stale state) — does not silently succeed

## Type Definitions

### AuthenticatorType
```typescript
type AuthenticatorType = "passkey" | "security_key" | "biometric";
```

Credential mechanism: software passkeys, dedicated security keys, or biometric sensors.

### AttestationTrustState
```typescript
type AttestationTrustState = "TRUSTED" | "UNVERIFIED" | "NOT_PROVIDED" | "REVOKED";
```

- **TRUSTED**: Attestation verified against known trusted roots (e.g., FIDO Alliance approved list)
- **UNVERIFIED**: Attestation present but not verified (user may need to approve or recertify)
- **NOT_PROVIDED**: No attestation statement provided (e.g., user opted out)
- **REVOKED**: Trust certificate or root has been revoked (authenticator may still work but is flagged)

### BackupEligibility
```typescript
type BackupEligibility = "AVAILABLE" | "DEVICE_ONLY" | "RECOVERY_DISABLED";
```

- **AVAILABLE**: This authenticator can be backed up and recovered cross-device
- **DEVICE_ONLY**: Credentials tied to this device (e.g., biometrics), cannot be recovered
- **RECOVERY_DISABLED**: User has explicitly disabled backup/recovery for this authenticator

### RevocationStatus
```typescript
type RevocationStatus = {
  isRevoked: boolean;
  revokedAt?: string;        // ISO 8601 timestamp
  revocationReason?: string;  // User-facing reason
};
```

Immutable once set. The `revokedAt` timestamp is server-generated and never changes.

### UsageMetadata
```typescript
type UsageMetadata = {
  createdAt: string;      // ISO 8601, never changes
  lastUsedAt?: string;    // ISO 8601, updated on each authentication
  usageCount: number;     // Total successful authentications
};
```

## Implementation Guidelines

### Component Usage

```typescript
import { AuthenticatorInventory } from "@/components/authenticators/authenticator-inventory";

export function SecuritySettings() {
  return (
    <AuthenticatorInventory
      onRevoked={(id) => {
        console.log(`Authenticator ${id} revoked`);
      }}
      onError={(error) => {
        console.error(`Operation failed: ${error.message}`);
      }}
    />
  );
}
```

### Error Handling

```typescript
import { getAuthenticators, type AuthenticatorList } from "@/lib/api/authenticators";
import { ApiError } from "@/lib/errors";

try {
  const signal = new AbortController().signal;
  const list: AuthenticatorList = await getAuthenticators(signal);

  for (const auth of list.authenticators) {
    if (auth.revocation.isRevoked) {
      console.warn(`${auth.name} is revoked as of ${auth.revocation.revokedAt}`);
    }
  }
} catch (err) {
  if (err instanceof ApiError) {
    if (err.status === 401) {
      // User session expired
      redirectToLogin();
    } else if (err.status === 403) {
      // User lacks permission
      showError("You do not have permission to view authenticators");
    } else {
      showError(`Error: ${err.message}`);
    }
  }
}
```

### Testing

Use synthetic fixtures defined in `tests/fixtures/authenticators.ts`:

```typescript
import {
  fullAuthenticatorFixture,
  revokedAuthenticatorFixture,
  multipleAuthenticatorsListFixture,
} from "@/tests/fixtures/authenticators";

describe("My Component", () => {
  it("should display revocation status", () => {
    const revoked = revokedAuthenticatorFixture();
    expect(revoked.revocation.isRevoked).toBe(true);
    expect(revoked.attestationTrust).toBe("REVOKED");
  });
});
```

## Boundary Conditions

### Idempotency and Replay Detection

- Each revocation has a unique `requestId`
- The same `requestId` used twice within a time window (e.g., 24 hours) is deduplicated
- Different `requestId` values for the same authenticator result in idempotent success (same timestamp, different audit trail)

**Example**:
```typescript
// First revocation: requestId = "req-1"
revokeAuthenticator("auth-1", signal);
// → { success: true, revokedAt: "2024-01-20T12:00:00Z", requestId: "req-1" }

// Replay of the same requestId (network retry)
revokeAuthenticator("auth-1", signal);
// With header: X-Request-ID: req-1
// → { success: true, revokedAt: "2024-01-20T12:00:00Z", requestId: "req-1" }

// New revocation request (user clicks "Revoke" again)
revokeAuthenticator("auth-1", signal);
// With header: X-Request-ID: req-2
// → { success: true, revokedAt: "2024-01-20T12:00:00Z", requestId: "req-2" }
```

### Concurrent Revocations

- Concurrent revocations of the same authenticator are serialized server-side
- Both operations succeed idempotently with the same timestamp
- Each receives a unique `requestId` for audit trails

### Stale State Handling

Client must handle the case where an authenticator is deleted or revoked between the list fetch and a subsequent revoke/update attempt:

```typescript
try {
  await revokeAuthenticator(authenticatorId, signal);
} catch (err) {
  if (err instanceof ApiError && err.status === 404) {
    // Authenticator was already revoked or deleted
    // Refresh the list and notify the user
    const updated = await getAuthenticators(signal);
    setAuthenticators(updated.authenticators);
    showInfo("This authenticator was already revoked");
  } else {
    throw err;
  }
}
```

## Migration and Versioning

The API version is tracked via versioned interfaces in `lib/api/generated/`:

- `AuthenticatorRecord` → `AuthenticatorRecordV1`
- API path: `/auth/authenticators` (versioned via OpenAPI contract)

If a future API change is required, a new interface and path are created:
- `AuthenticatorRecordV2`
- `/v2/auth/authenticators`

Clients must explicitly opt into new versions; backward compatibility is maintained for 2 major releases.

## Operational Evidence

### Audit Logging

Each operation includes evidence for compliance and debugging:

- **List fetch**: `retrievedAt` timestamp
- **Revocation**: `requestId`, `revokedAt`, `revocationReason`
- **Updates**: `lastUsedAt` from usage metadata

### Monitoring

Track these metrics:

- Revocation success rate and latency
- Trust state distribution (TRUSTED vs. UNVERIFIED vs. REVOKED)
- Backup eligibility breakdown (AVAILABLE vs. DEVICE_ONLY vs. RECOVERY_DISABLED)
- Error rates by status code (401, 403, 404, 500)
- Stale revocation attempts (404 errors)

## References

- [FIDO Alliance Authenticator Attestation](https://fidoalliance.org/metadata/)
- [WebAuthn Attestation and Assertion](https://www.w3.org/TR/webauthn-2/#attestation-formats)
- [OWASP Credential Revocation](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)
