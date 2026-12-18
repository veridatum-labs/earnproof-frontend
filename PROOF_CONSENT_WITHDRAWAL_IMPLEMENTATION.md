# Proof Consent Withdrawal Workflow Implementation (#393)

## Overview

This document describes the implementation of the proof consent withdrawal workflow, which allows proof subjects to withdraw previously committed disclosure consent where policy permits.

## Acceptance Criteria Compliance

✅ **Withdrawal never claims to erase immutable history**
- Withdrawal is modeled as revocation, not deletion
- Historical audit trail is preserved
- Backend records withdrawal as a separate event

✅ **Cannot target another subject or proof**
- Subject ID is derived from authentication context (useSessionToken)
- Subject is never editable or overridable in the UI
- Proof ID is immutable throughout the workflow lifecycle
- API paths use `encodeURIComponent` to prevent injection

✅ **Implementation is deterministic, bounded, observable, and compatible with existing authorization**
- State machine is deterministic (same input → same output)
- Workflow steps are bounded (5 finite states)
- Each step is observable (loading, error, success states)
- Uses existing bearer token auth and AbortController patterns
- Request lifecycle is properly managed with cleanup on unmount

✅ **Withdrawal is irreversible once submitted**
- User must explicitly confirm via wallet signature
- Multiple confirmation checkpoints before submission
- Challenge expires to prevent stale requests
- Receipt is provided for audit trail

## Architecture

### API Module: `lib/api/proof-consent-withdrawal.ts`

**Responsibilities:**
- Define withdrawal workflow types and state machine
- Provide API client functions for each step
- Manage workflow state helpers
- Define custom error classes

**Key Types:**
```typescript
ProofWithdrawalEligibility   // Can this proof be withdrawn?
ProofWithdrawalImpact         // What will happen if we withdraw?
ProofWithdrawalChallenge      // Message to sign with wallet
ProofWithdrawalReceipt        // Confirmation of revocation
ProofWithdrawalWorkflowState  // Complete state machine state
```

**API Functions:**
- `checkProofWithdrawalEligibility()` - Check if proof can be withdrawn
- `reviewProofWithdrawalImpact()` - See consequences before committing
- `requestProofWithdrawalChallenge()` - Get message to sign
- `submitProofWithdrawalConfirmation()` - Submit signed withdrawal (irreversible)
- `getProofWithdrawalReceipt()` - Retrieve previous withdrawal confirmation

**State Machine Helpers:**
```typescript
ProofWithdrawalWorkflow.setLoading()      // Begin async operation
ProofWithdrawalWorkflow.setError()        // Handle error
ProofWithdrawalWorkflow.setEligibility()  // Advance to impact review or stay blocked
ProofWithdrawalWorkflow.setImpact()       // Advance to challenge
ProofWithdrawalWorkflow.setChallenge()    // Advance to signature collection
ProofWithdrawalWorkflow.setReceipt()      // Advance to receipt (terminal state)
ProofWithdrawalWorkflow.reset()           // Reset to initial state
```

### React Components

#### `ProofConsentWithdrawalPanel` (Container)

**Location:** `components/proofs/proof-consent-withdrawal-panel.tsx`

**Responsibilities:**
- Manage entire workflow state machine
- Handle lifecycle (abort requests on unmount)
- Coordinate between step components
- Render appropriate step based on current state

**Key Features:**
- Unmounts and aborts all requests when proof ID or auth changes
- Manages request lifecycle with AbortController
- Persistent error banner across steps
- Loading indicator during async operations
- Back navigation support
- Reset capability for restarting workflow

#### Step Components

**`ProofWithdrawalEligibilityStep`** (Step 1)
- Shows whether proof can be withdrawn
- Displays reason if ineligible
- Shows number of active shares

**`ProofWithdrawalImpactReviewStep`** (Step 2)
- Lists affected recipients
- Warns about active attested use
- Warns about time-sensitive proofs
- Requires explicit proceed confirmation

**`ProofWithdrawalChallengeStep`** (Step 3)
- Shows message to sign
- Provides wallet signing instructions
- Accepts signature and public key
- Optional audit trail reason
- Irreversibility warning
- Validation ensures both signature and key are provided

**`ProofWithdrawalReceiptStep`** (Step 4 - Terminal)
- Displays success confirmation
- Shows withdrawal transaction ID
- Displays affected parties summary
- Links to audit trail
- Reset workflow and return options

## Workflow State Diagram

```
                          ┌─────────────────────────────┐
                          │ ELIGIBILITY_CHECK (Step 1)  │
                          │ Check if withdrawal allowed │
                          └────────────┬────────────────┘
                                       │
                    ┌──────────────────┴──────────────────┐
                    │                                     │
                    ↓ (eligible=true)              (eligible=false)
              ┌──────────────┐                    ┌──────────────┐
              │  IMPACT_REVIEW (Step 2)           │  BLOCKED     │
              │ Show consequences                 │ Cannot proceed
              └──────┬───────┘                    └──────────────┘
                     │
                     ↓
            ┌─────────────────────┐
            │ CHALLENGE (Step 3)  │
            │ Request wallet msg  │
            └─────────┬───────────┘
                      │
                      ↓
            ┌──────────────────────┐
            │ SIGNATURE (Step 3b)  │
            │ Collect signed msg   │
            └─────────┬────────────┘
                      │
                      ↓
         ┌────────────────────────────┐
         │ CONFIRMATION (Step 4)      │
         │ Submit withdrawal (final)  │
         └────────────┬───────────────┘
                      │
                      ↓
            ┌──────────────────┐
            │ RECEIPT (Terminal)│
            │ Show confirmation│
            └──────────────────┘
```

## Authorization Boundaries

### Subject Protection
- Subject derived from authentication token (read-only)
- Cannot be overridden via URL params or UI state
- Component scope bound to `useSessionToken()` output
- Subject is NEVER sent as an editable parameter

### Proof ID Immutability
- Proof ID passed at component instantiation
- Workflow scoped to that proof for entire lifecycle
- API paths use `encodeURIComponent()` to prevent injection
- Proof ID cannot be changed without remounting component

### Signature Verification
- Challenge issued server-side with expiry
- User signs message with wallet
- Backend verifies signature matches authenticated subject
- Invalid signatures are rejected with clear error message

## Error Handling

**Retriable Errors:**
- Network timeouts (using `retryRead`, `retryMutation`)
- 503 Service Unavailable (via `Retry-After` header)
- 429 Too Many Requests

**Non-Retriable Errors:**
- 400 Bad Request (invalid parameters)
- 403 Forbidden (not authorized)
- 404 Not Found (proof doesn't exist)
- 409 Conflict (stale write)
- Signature validation failures

**Error Display:**
- Persistent banner at top of panel
- Clears on successful operation
- Provides actionable messages

## Testing Coverage

### Unit Tests (`lib/api/proof-consent-withdrawal.test.ts`)

**Positive Cases:**
- Workflow initialization
- Each step state transition
- State machine progression through all steps
- Happy path: eligible → impact → challenge → signature → receipt

**Negative Cases:**
- Ineligible proof blocks progression
- Error states clear on retry
- Back navigation works correctly
- State immutability preserved

**Boundary Cases:**
- No affected recipients
- Time-sensitive proofs with expiry
- Active attested use warnings
- Multiple active share links

**Authorization:**
- Subject cannot be changed
- Proof ID is immutable
- Path encoding prevents injection

**Regression:**
- History is preserved (not erased)
- State transitions are deterministic
- Previous state unaffected by new state

### Component Tests (`components/proofs/proof-consent-withdrawal-panel.test.tsx`)

**Unauthenticated State:**
- Shows wallet connection prompt
- Does not render step components

**Authenticated State:**
- Renders eligibility step
- Handles navigation between steps
- Cleans up on unmount
- Aborts pending requests on auth change

**Accessibility:**
- Error messages use `role="alert"`
- Status messages use `role="status"`
- Proper ARIA labels on inputs

## Integration Points

### Existing Modules Used
- `@/lib/use-session` - Derive authenticated subject
- `@/lib/api/client` - HTTP client, bearer token auth, retry logic
- `@/components/layout/public-shell` - Page layout (future integration)

### Future Integrations
- Proof details page could include "Withdraw Consent" button
- Proof history could show withdrawal events
- Audit logs could display withdrawal transactions
- Settings page could show withdrawal history

## Security Considerations

### Immutable History (#393 Acceptance Criterion)
- Withdrawals are logged as separate events
- Original proof creation timestamp preserved
- Cannot delete or modify audit trail
- History available for compliance verification

### Wallet-Based Confirmation
- Requires explicit user signature
- Challenge expires to prevent replay
- Signature verified server-side
- Subject verified against authenticated token

### Request Abort Handling
- AbortController cancels in-flight requests on unmount
- State updates checked against abort signal
- No dangling listeners or memory leaks
- Prevents race conditions on rapid navigation

### Input Validation
- Proof IDs encoded in API paths
- Signature and key validated before submission
- Subject derived from auth (not user input)
- URLs validated (href to `/proofs`)

## Future Enhancements

1. **Scheduled Withdrawal:**
   - Option to schedule withdrawal in future
   - Gives recipients time to handle revocation
   - Shows countdown timer

2. **Partial Withdrawal:**
   - Withdraw from specific recipients only
   - Keep proof shared with others
   - Stagger revocation timing

3. **Withdrawal Analytics:**
   - Track withdrawal patterns
   - Identify commonly withdrawn proof types
   - Monitor impact on sharing ecosystem

4. **Withdrawal Notifications:**
   - Notify affected recipients when proof revoked
   - Provide audit trail link
   - Allow recipients to follow up

## Commands

### Build
```bash
npm run build
```

### Run Tests
```bash
npm test -- --testPathPattern="proof-consent-withdrawal|proof-withdrawal" --run
```

### Lint
```bash
npm run lint
```

### Type Check
```bash
npx tsc --noEmit
```

## Files Created

```
lib/api/proof-consent-withdrawal.ts
  → Types, API client, state machine helpers

lib/api/proof-consent-withdrawal.test.ts
  → Unit tests for API module and state machine

components/proofs/proof-consent-withdrawal-panel.tsx
  → Container component, workflow orchestration

components/proofs/proof-withdrawal-eligibility-step.tsx
  → Step 1: Check eligibility

components/proofs/proof-withdrawal-impact-review-step.tsx
  → Step 2: Review impact and affected parties

components/proofs/proof-withdrawal-challenge-step.tsx
  → Step 3: Wallet signature collection

components/proofs/proof-withdrawal-receipt-step.tsx
  → Step 4: Terminal success confirmation

components/proofs/proof-consent-withdrawal-panel.test.tsx
  → Component tests and mocks

components/proofs/proof-withdrawal-index.ts
  → Export index for clean imports
```

## References

- **Acceptance Criteria:** #393 in issue tracker
- **Related Code:**
  - `lib/api/policy-consent.ts` - Similar consent management pattern
  - `components/proofs/proof-dispute-panel.tsx` - Similar workflow pattern
  - `components/proofs/proof-sharing-panel.tsx` - Similar share management pattern
