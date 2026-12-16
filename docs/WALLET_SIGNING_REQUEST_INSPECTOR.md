# Wallet Signing Request Origin Inspector

## Overview

The wallet signing request origin inspector provides an explicit, accessible workflow for reviewing wallet signing requests before approval. It displays request origin, route, contract, network, operation, canonical payload digest, and session binding — ensuring users can verify that the signing payload matches their intent.

## Architecture

### Core Components

1. **Types** (`lib/wallet/signing-request-inspector-types.ts`)
   - `WalletSigningRequestInspection`: Complete inspection data for display
   - `PayloadDigest`: SHA-256 digest of the signing payload
   - `SessionBinding`: Session validation and wallet address binding
   - `SigningOperation`: Operation details and contract information
   - `SigningRequestRoute`: Origin and routing context
   - `SigningNetworkContext`: Network configuration

2. **Validator** (`lib/wallet/signing-request-validator.ts`)
   - `validateSigningRequest()`: Comprehensive validation with all checks
   - `validateSessionBinding()`: Ensures request is bound to current session
   - `validateNetworkContext()`: Prevents network mismatches
   - `validatePayloadIntegrity()`: Verifies digest matches actual payload
   - `validateRequestFreshness()`: Prevents replay and stale-state attacks
   - `validateOperations()`: Checks for suspicious operation patterns
   - `computePayloadDigest()`: Deterministic SHA-256 digest computation
   - `isNewRequest()`: Replay attack detection
   - `isAuthorizedForAction()`: Authorization checks

3. **UI Component** (`components/wallet/signing-request-inspector.tsx`)
   - `SigningRequestInspector`: React component for displaying inspection UI
   - Displays all required fields in readable format
   - Shows errors and warnings from validation
   - Blocks approval on validation failures
   - Provides expand/collapse for detailed operation information

4. **Builder** (`lib/wallet/signing-request-inspection-builder.ts`)
   - `buildSigningRequestInspection()`: Constructs inspection from operation metadata
   - `buildWalletRotationSigningInspection()`: Specialized builder for rotation workflows
   - `isInspectionComplete()`: Validates inspection has all required fields
   - `sanitizeInspectionForLogging()`: Safe logging of inspection data

## Security Guarantees

### Session Binding
- Requests are cryptographically bound to the authenticated session
- Session ID, wallet address, and expiration are validated
- Prevents approval by unauthorized users or in stale sessions

### Payload Integrity
- SHA-256 digest computed from exact signing payload
- User confirms digest before approval
- Prevents payload tampering between inspection and signing

### Network Isolation
- Network context is validated against application configuration
- Mismatched networks block approval by default
- Prevents cross-network replay attacks

### Replay Prevention
- Each request has a unique ID
- Request IDs are tracked to prevent reuse
- Requests expire after configurable duration (default: 10 minutes)

### Authorization
- Request action must match intended operation
- Prevents authorization bypass through request substitution

## Usage

### Basic Integration

```typescript
import { SigningRequestInspector } from "@/components/wallet/signing-request-inspector";
import {
  buildSigningRequestInspection,
  computePayloadDigest,
} from "@/lib/wallet/signing-request-validator";

// 1. Create the signing payload
const payload = JSON.stringify({
  purpose: "wallet-rotation-verify",
  intentId: "intent-123",
  walletAddress: "GAAAA...",
});

// 2. Compute payload digest
const digest = await computePayloadDigest(payload);

// 3. Build inspection data
const inspection = buildSigningRequestInspection(
  {
    path: "/wallet/rotation/verify",
    action: "wallet-rotation-verify",
    initiatedAt: new Date().toISOString(),
    requestId: crypto.randomUUID(),
  },
  [
    {
      type: "invoke_host_function",
      description: "Verify wallet key",
      contract: {
        address: "CBQHD3V2O7LQHT4OMP7Q32RMKOBQMHP7MCT6XXF4GYXBZXSMHXOY46F",
        displayName: "Rotation Contract",
        isTrusted: true,
      },
    },
  ],
  digest,
);

// 4. Render inspector
<SigningRequestInspector
  inspection={inspection}
  payload={payload}
  expectedAction="wallet-rotation-verify"
  onApprove={() => {
    // User approved - proceed with signing
  }}
  onReject={() => {
    // User rejected - cancel operation
  }}
/>;
```

### Wallet Rotation Example

```typescript
import {
  buildWalletRotationSigningInspection,
  computePayloadDigest,
} from "@/lib/wallet/signing-request-validator";

// Before requesting wallet signature for rotation verification
const challengeMessage = JSON.stringify({
  purpose: "earnproof.wallet-rotation.v1",
  intentId: "intent-123",
  network: "testnet",
  role: "current",
  walletAddress: "GAAAA...",
  challengeId: "challenge-123",
  expiresAt: "2026-01-01T12:00:00.000Z",
});

const digest = await computePayloadDigest(challengeMessage);
const requestId = crypto.randomUUID();

const inspection = buildWalletRotationSigningInspection(
  "current",
  "GAAAA...",
  "intent-123",
  digest,
  requestId,
);

<SigningRequestInspector
  inspection={inspection}
  payload={challengeMessage}
  expectedAction="wallet-rotation-current"
  onApprove={() => {
    // Proceed with wallet.signMessage(challengeMessage)
  }}
  onReject={() => {
    // Cancel rotation flow
  }}
/>;
```

## Validation Behavior

### Validation Checks

| Check | Severity | Blocks Approval | Triggered By |
| --- | --- | --- | --- |
| Session binding | Error | Yes | Missing session, wallet mismatch, session expired |
| Network context | Error | Yes* | Network mismatch (configurable) |
| Payload digest | Error | Yes | Digest mismatch |
| Request freshness | Error | Yes | Request older than max age (default: 10 min) |
| Authorization | Error | Yes | Action mismatch |
| Replay detection | Error | Yes | Duplicate request ID |
| Operations validation | Warning/Error | Depends | Untrusted contract (warning), no operations (error) |

*Network check can be disabled via config if network flexibility is needed.

### Failure Modes

**Session Validation Failure**
- User is not authenticated
- Session wallet doesn't match inspection binding
- Session has expired

Action: Block approval, show error message

**Payload Integrity Failure**
- Computed digest doesn't match inspection digest
- Indicates potential payload tampering

Action: Block approval, show critical error

**Stale Request Failure**
- Request was initiated more than 10 minutes ago
- Prevents use of stale inspection data

Action: Block approval, prompt user to initiate new request

**Network Mismatch Failure**
- Request targets different Stellar network than configured
- Prevents accidental cross-network transactions

Action: Block approval (unless disabled), show network conflict

## Testing

### Unit Tests

Located in `lib/wallet/__tests__/signing-request-validator.test.ts`:

- Payload digest computation and comparison
- Session binding validation
- Network context validation
- Payload integrity checks
- Request freshness validation
- Operation validation
- Comprehensive validation with multiple failures
- Authorization checks
- Replay attack detection

### Component Tests

Located in `components/wallet/__tests__/signing-request-inspector.test.tsx`:

- Component rendering and accessibility
- Display of all required fields
- Collapsible operations section
- Validation error and warning display
- Approve/reject button state management
- Payload digest computation and display
- Loading state handling
- Multiple operations handling

### Test Fixtures

Located in `tests/fixtures/wallet-rotation-api.ts`:

- `makeSigningRequestInspection()`: Creates mock inspection data for tests
- Pre-configured with valid wallet addresses and rotation intent metadata

### Running Tests

```bash
# Run all wallet signing request tests
npm test -- signing-request

# Run with coverage
npm test -- signing-request --coverage

# Run specific test file
npm test -- signing-request-validator.test.ts
```

## Operational Evidence

### Validation Success
When validation passes:
- All checks complete without errors
- Inspection data matches payload digest
- Session is current and valid
- Approve button is enabled
- Component ready for user interaction

Example flow:
1. User navigates to wallet rotation
2. Inspector component mounts
3. Validation runs (all checks pass)
4. UI shows "Approve & Sign" button enabled
5. User clicks approve
6. `onApprove` callback fires
7. Application proceeds with signing

### Validation Failure
When validation fails with errors:
- Specific failure reason displayed to user
- Approve button remains disabled
- User can click Reject to cancel
- System logs validation failure (non-sensitive)

Example failure scenario:
1. Session expires between inspection build and display
2. `validateSessionBinding()` returns "Session has expired"
3. Inspector renders error message
4. Approve button disabled
5. User must refresh authentication before retrying

### Replay Attack Prevention
When duplicate request is detected:
- `isNewRequest()` returns false
- Validation fails with "Request ID has already been processed"
- User must initiate new request
- Old request ID no longer accepted

## Configuration

### Inspector Configuration

```typescript
const config: SigningInspectorConfig = {
  // Show SHA-256 digest of payload
  showPayloadDigest: true,

  // Require current, valid session for approval
  requireValidSession: true,

  // Block approval if network mismatches configured network
  blockOnNetworkMismatch: true,

  // Set of trusted contract addresses
  trustedContracts: new Set([
    "CBQHD3V2O7LQHT4OMP7Q32RMKOBQMHP7MCT6XXF4GYXBZXSMHXOY46F",
  ]),
};
```

### Component Props

```typescript
interface SigningRequestInspectorProps {
  // The signing request inspection data to display
  inspection: WalletSigningRequestInspection;

  // The raw payload bytes that will be signed
  payload: string | Uint8Array;

  // Expected action to verify authorization
  expectedAction: string;

  // Called when user approves the request
  onApprove: () => void;

  // Called when user rejects the request
  onReject: () => void;

  // Optional: disable approval (e.g., during signing)
  isDisabled?: boolean;
}
```

## Accessibility

The component is built with accessibility as a first-class concern:

- Semantic HTML with proper role attributes
- ARIA labels for regions and status updates
- Keyboard navigation support (Tab, Enter, Space)
- Color not sole indicator of status (icons + text)
- Clear error messaging for validation failures
- Proper heading hierarchy
- Status updates announced to screen readers

## Limitations and Future Work

### Current Limitations

1. **Replay cache is in-memory**: Not suitable for multi-tab scenarios. Consider persistent storage for production.

2. **Single session validation**: Assumes single-session user. Multi-device workflows may require additional session management.

3. **Contract trust is static**: Trusted contract set is configured at build time. Dynamic allowlisting would be more flexible.

4. **Fixed 10-minute expiry**: Request freshness timeout is hardcoded. Could be made configurable per operation.

### Future Enhancements

1. Add persistent replay cache backed by IndexedDB
2. Support for multi-device session management
3. Dynamic contract trust via backend API
4. Configurable request expiry per operation type
5. Biometric confirmation option for sensitive operations
6. Rate limiting on signing requests
7. Audit logging of all signing inspections
8. Signing request templates for common operations

## Troubleshooting

### "No active session" Error
**Cause**: User is not authenticated
**Solution**: Redirect to login before showing inspector

### "Session wallet mismatch" Error
**Cause**: Inspector is for different wallet than current session
**Solution**: Re-authenticate with correct wallet or initiate new request

### "Network mismatch" Error
**Cause**: Request targets different network than configured
**Solution**: Verify intended network and ensure app config is correct

### "Request is stale" Error
**Cause**: Request was initiated more than 10 minutes ago
**Solution**: Initiate a new signing request

### "Payload digest mismatch" Error
**Cause**: Payload was modified after digest computation
**Solution**: Check for payload modifications, may indicate tampering

## References

- Stellar Protocol: https://developers.stellar.org/
- SHA-256: https://en.wikipedia.org/wiki/SHA-2
- Session Management: `lib/session.ts`
- Wallet Rotation: `lib/wallet-rotation/store.ts`
