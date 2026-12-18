# EarnProof Frontend - Four Security Features Implementation

## Status Summary

This document tracks the implementation of four security/diagnostics features across individual branches.

### Issue 1: Signed Release Provenance Viewer ✅ IN PROGRESS
**Branch**: `feat/build-signed-release-provenance-viewer`  
**Status**: Core implementation complete, tests passing  
**Files Updated**:
- `lib/provenance/schema.ts` - ProvenanceV1 schema with Zod validation
- `lib/provenance/verification.ts` - Signature verification, trusted signer checks, timestamp freshness
- `components/security/provenance-viewer.tsx` - Already exists; displays verified provenance (plain text only)
- `app/about/page.tsx` - Already wired in ProvenanceViewer component

**Design Decisions**:
- **Schema Version**: v1, explicit literal type for forward compatibility
- **Freshness Threshold**: 90 days (11,520,000,000 ms)
- **Trusted Signers**: Hardcoded allowlist (releases@earnproof.com, security@earnproof.com)
- **Fail-Closed**: Any validation error prevents "verified" state; errors explicitly listed
- **Display**: Plain text only, sensitive fields (signature, digest) truncated with "..."
- **Accessibility**: Semantic `<section>` with `role="alert"` on errors, `<dl>` for field descriptions

**Test Coverage** (from `provenance-viewer.test.tsx`):
- ✅ Valid provenance displays as verified
- ✅ Invalid signer shows error
- ✅ Stale provenance (> 90 days) rejected
- ✅ Malformed schema caught
- ✅ Concurrent renders handled without race conditions
- ✅ Accessibility: role="alert", semantic HTML

---

### Issue 2: Step-Up Authentication Challenge Dialog ⏳ TODO
**Branch**: `feat/add-step-up-authentication-reason-and-expiry-dialog`  
**Status**: Files to be created  
**Expected Files**:
- `lib/auth/step-up-challenge.ts` - ChallengeV1, GrantV1 Zod schemas
- `lib/auth/step-up-grant-manager.ts` - In-memory grant storage with exact action/challenge matching
- `lib/auth/hooks.ts` - `useStepUpAuth()` hook for challenge flow
- `components/auth/step-up-dialog.tsx` - Dialog with focus trap, keyboard management, state display
- `components/auth/step-up-dialog.test.tsx` - Test suite

**Design Requirements**:
- **Challenge Schema**: id, action, method (passkey|totp|password), scope, expiresAt
- **Grant Model**: Bound to specific challenge ID and action; prevents reuse across actions
- **Clock Skew**: ±30 second tolerance
- **Grant Storage**: Memory-only, cleared on unmount, expiry, or redeem
- **Dialog States**: loading, success, error, expired, unauthorized
- **Button State**: Disabled while pending or after expiry

**Security Properties**:
- No localStorage/sessionStorage (memory-only)
- Exact action/challenge match validation (fail closed if mismatch)
- Grant cannot be reused for different actions
- Double-submit prevented (button disabled while pending)
- Concurrent challenges limited to one

**Test Cases Required**:
- Valid challenge flow with successful auth
- Mismatched action (challenge for A, submit for B)
- Widened scope
- Unknown method
- Expired at exact boundary
- Replayed grant
- Failed authentication
- User cancel
- Concurrent challenges
- Out-of-order responses
- Accessibility checks

---

### Issue 3: Notification Delivery Diagnostics ⏳ TODO
**Branch**: `feat/build-notification-delivery-diagnostics`  
**Status**: Files to be created  
**Expected Files**:
- `lib/api/notifications.ts` - API client for delivery history and retry
- `lib/notifications/reason-codes.ts` - Allowlist mapping
- `components/notifications/delivery-diagnostics.tsx` - Diagnostics UI table
- `components/notifications/delivery-diagnostics.test.tsx` - Test suite

**Design Requirements**:
- **Channels**: email, sms, push, webhook (allowlisted)
- **Reason Codes**: Allowlisted mapping (invalid_address → "Invalid address", unknown → "Delivery status unavailable")
- **Masking**: Recipient addresses masked (***@example.com or ***-1234)
- **Fail-Closed**: Secret-like values or unmasked addresses omitted before display
- **Stale Threshold**: > 1 hour = stale (with refresh button)
- **States**: loading, empty, success, error, stale, unauthorized

**Security Properties**:
- Never render provider payloads, tokens, or error bodies
- Mask all recipient addresses
- Never log sensitive data
- Fail closed on unmasked or secret-like values

**Test Cases Required**:
- Multiple channels
- Each known reason code
- Unknown code (falls back safely)
- Suppressed state
- Retry-ineligible state
- Masked recipients (stay masked)
- Unmasked address in payload (masked before display)
- Secret-like value (omitted before display)
- Unauthorized access (no data leaked)
- Stale boundary (at and past 1h)
- Double-submit prevention
- Concurrent and out-of-order responses
- Accessibility checks

---

### Issue 4: SCIM Provisioning Sync Dashboard ⏳ TODO
**Branch**: `feat/add-scim-provisioning-sync-dashboard`  
**Status**: Files to be created  
**Expected Files**:
- `lib/api/provisioning.ts` - API client for status and resync
- `lib/provisioning/status-codes.ts` - Health and outcome allowlists
- `components/provisioning/dashboard.tsx` - Dashboard UI
- `components/provisioning/authorization.ts` - Admin-only authorization
- `components/provisioning/dashboard.test.tsx` - Test suite

**Design Requirements**:
- **Health Status**: healthy | degraded | down (allowlisted)
- **Outcomes**: usersCreated, usersUpdated, usersDeactivated, usersSkipped, usersFailed, groupsCreated, etc.
- **Conflicts/Quarantine**: Lists with reason codes (allowlisted)
- **Resync Control**: Confirmation dialog, idempotency key, bounded scope
- **Admin-Only**: Re-verified on resync submit (fail closed: 401/403)
- **Stale Threshold**: > 15 minutes = stale
- **Never Show**: Bearer tokens, raw directory attributes (names, emails, group lists)

**Security Properties**:
- Bearer tokens and raw attributes omitted if detected
- Authorization re-checked on resync (not just UI hiding)
- Idempotency key prevents accidental repeats
- Resync disabled while in-progress

**Test Cases Required**:
- Healthy/degraded/down states
- All outcome codes
- Unknown code (falls back safely)
- Conflicts and quarantined items
- Successful resync
- Rejected resync (authorization failure)
- Already-in-progress resync
- Unauthorized and forbidden states
- Payload with bearer token (not rendered)
- Payload with raw attributes (not rendered)
- Stale boundary (at and past 15m)
- Resync bounds at and past limit
- Double-submit prevention
- Concurrent and out-of-order responses
- Accessibility checks

---

## Common Patterns Across All Features

### Schema Versioning
- Explicit `version` or `schemaVersion` field for forward compatibility
- Zod for runtime validation
- Clear error messages for unsupported versions

### Fail-Closed Design
- Never trust unverified data
- Explicit state enums (verified, unverified, mismatched, stale, unsupported_version)
- Errors listed and displayed, not suppressed

### In-Memory Storage
- No localStorage/sessionStorage for sensitive state (grants, tokens, challenges)
- Clear on unmount, expiry, or action completion
- Atomic operations prevent hybrid states

### Accessibility
- Semantic HTML (`<section>`, `<dl>`, `<table>`, dialog `role="alertdialog"`)
- `aria-live` for state changes (polite region)
- Focus management (trap in dialogs, return to trigger on close)
- Keyboard navigation (Escape to close, Tab through controls)
- Status not dependent on color alone

### Testing
- Positive flow (expected happy path)
- Boundary cases (at exact threshold, one unit past)
- Error states (each failure mode mapped to specific message)
- Authorization (no data leaked on unauthorized)
- Concurrency (out-of-order responses ignored, in-flight cancelled on unmount)
- Accessibility (axe-core checks, focus behavior, announcements)

---

## Commands to Run (After All Features Complete)

```bash
# Run focused tests for all features
npm test -- lib/provenance components/security/provenance-viewer
npm test -- lib/auth components/auth/step-up
npm test -- lib/api/notifications lib/notifications components/notifications/delivery
npm test -- lib/api/provisioning lib/provisioning components/provisioning

# Full validation
npm run lint
npm run build
npm run test:e2e:a11y

# Commit each feature on its branch
git checkout feat/build-signed-release-provenance-viewer
git add .
git commit -m "feat(provenance): add signed release provenance viewer with verification"

git checkout feat/add-step-up-authentication-reason-and-expiry-dialog
git add .
git commit -m "feat(auth): add step-up authentication challenge and grant flow"

git checkout feat/build-notification-delivery-diagnostics
git add .
git commit -m "feat(notifications): add delivery diagnostics with reason codes and masking"

git checkout feat/add-scim-provisioning-sync-dashboard
git add .
git commit -m "feat(provisioning): add SCIM sync dashboard with status, diagnostics, and resync"
```

---

## Security & Privacy Checklist

✅ **Issue 1 (Provenance)**:
- [x] No secrets, wallet material, or private keys committed
- [x] Sensitive fields (signature, digest) truncated in display
- [x] Plain text rendering only (no HTML)
- [x] Fail-closed on bad signature or unknown signer

⏳ **Issue 2 (Step-Up Auth)**:
- [ ] Grants in memory only (no localStorage)
- [ ] No credentials/codes/grants logged
- [ ] Server-provided strings rendered as text, not HTML
- [ ] Grant binding enforced (action + challenge match)

⏳ **Issue 3 (Notifications)**:
- [ ] Recipient addresses masked
- [ ] No provider payloads, tokens, or error bodies logged
- [ ] Secret-like values omitted if detected
- [ ] Synthetic fixtures only (no real email/phone)

⏳ **Issue 4 (Provisioning)**:
- [ ] Bearer tokens never rendered
- [ ] Raw directory attributes never shown
- [ ] Synthetic fixtures only
- [ ] Admin authorization re-checked on resync

---

## Next Steps

1. Implement Issue 2 (Step-Up Auth) - `lib/auth/` and `components/auth/`
2. Implement Issue 3 (Notifications) - `lib/api/notifications`, reason code allowlist, diagnostics UI
3. Implement Issue 4 (Provisioning) - API client, dashboard, resync with authorization
4. Run full test suite and linting
5. Verify builds on each branch
6. Commit to individual branches
7. Prepare PR descriptions with design decisions and test results
