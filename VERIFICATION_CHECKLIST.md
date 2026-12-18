# Verification Checklist

## ISSUE 1: Signed Release Provenance Viewer

### Files
- [x] `lib/provenance/schema.ts` - Zod schema with v1 literal, datetime, regex patterns
- [x] `lib/provenance/verification.ts` - Verification logic with pinned signers
- [x] `lib/provenance/types.ts` - Type exports
- [x] `components/security/provenance-viewer.tsx` - React component with fetch, verify, display
- [x] `lib/provenance/verification.test.ts` - 7 test suites
- [x] `components/security/provenance-viewer.test.tsx` - 11 test suites
- [x] `app/about/page.tsx` - Integration point

### Verification Requirements
- [x] Schema validation enforces v1 version
- [x] Digest format: `sha256:<64-hex-chars>` enforced
- [x] Signature format: 128 hex characters required
- [x] Pinned signers: `releases@earnproof.com`, `security@earnproof.com`
- [x] Timestamp validation: < 90 days old
- [x] Boundary test: exactly 90 days passes, 91+ days fails
- [x] Plain text display only (no HTML)
- [x] Sensitive fields masked (signature/digest truncated)
- [x] Timestamps formatted as localized dates
- [x] Concurrent verification handled
- [x] Accessibility: role="alert", semantic structure
- [x] Error states show verification failures
- [x] Stale data marked (> 1h old)

### Test Coverage
- [x] Valid provenance passes all checks
- [x] Invalid schema rejected
- [x] Invalid digest format rejected
- [x] Invalid signature format rejected
- [x] Untrusted signer rejected
- [x] Stale provenance (> 90d) rejected
- [x] Boundary test at 90 days
- [x] Future timestamps rejected
- [x] Trusted signer accepted (both emails)
- [x] Field labels available
- [x] Concurrent verifications work
- [x] Component loading state shown
- [x] Component success state displayed
- [x] Component error state shown
- [x] Failure details shown
- [x] Sensitive data masked
- [x] Localized timestamps
- [x] Release ID parameter supported
- [x] Accessibility attributes correct
- [x] Error alerts have correct role
- [x] Concurrent renders handled

---

## ISSUE 2: Step-Up Auth Challenge Dialog

### Files
- [x] `lib/auth/step-up-challenge.ts` - Zod schemas and validation functions
- [x] `lib/auth/step-up-grant-manager.ts` - In-memory storage with cleanup
- [x] `lib/auth/hooks.ts` - `useStepUpAuth()` hook
- [x] `components/auth/step-up-dialog.tsx` - Dialog component with focus trap
- [x] `lib/auth/step-up-challenge.test.ts` - Schema tests
- [x] `lib/auth/step-up-grant-manager.test.ts` - Manager tests
- [x] `components/auth/step-up-dialog.test.tsx` - Component tests
- [x] `app/settings/security/page.tsx` - Integration page

### Verification Requirements
- [x] ChallengeV1 schema enforces required fields
- [x] GrantV1 schema enforces required fields
- [x] validateGrantMatch enforces exact action match
- [x] validateGrantMatch enforces exact scope match
- [x] isGrantValid checks expiry (< not <=)
- [x] Manager stores and retrieves grants
- [x] Manager auto-cleanup removes expired
- [x] Manager verify combines all checks
- [x] Manager revoke removes grant
- [x] useStepUpAuth fetches challenge
- [x] useStepUpAuth submits challenge
- [x] useStepUpAuth stores grant in manager
- [x] Hook isValid checks expiry
- [x] Dialog shows challenge details
- [x] Dialog implements focus trap
- [x] Dialog Escape key cancels
- [x] Dialog Tab focus cycling works
- [x] Dialog button disabled while loading
- [x] Dialog button disabled when expired
- [x] Dialog shows error on failure
- [x] Dialog shows expiry warning
- [x] Dialog shows time remaining
- [x] Focus restoration on grant success

### Test Coverage
- [x] Valid challenge passes schema
- [x] Invalid schema rejected
- [x] Invalid method rejected
- [x] Valid grant passes schema
- [x] Grant match with correct action/scope
- [x] Grant mismatch with wrong action
- [x] Grant mismatch with wrong scope
- [x] Grant mismatch with both wrong
- [x] Grant valid when not expired
- [x] Grant invalid when expired
- [x] Grant invalid at exact expiry boundary
- [x] Manager store and get
- [x] Manager get non-existent returns null
- [x] Manager removes expired on get
- [x] Manager verify correct match
- [x] Manager verify wrong action
- [x] Manager verify wrong scope
- [x] Manager verify non-existent
- [x] Manager verify expired
- [x] Manager revoke
- [x] Manager cleanup removes expired
- [x] Manager concurrent stores
- [x] Manager concurrent verify
- [x] Dialog displays loading
- [x] Dialog displays details
- [x] Dialog calls onCancel
- [x] Dialog displays error
- [x] Dialog disables button while loading
- [x] Dialog handles Escape key
- [x] Dialog focus trap working
- [x] Dialog shows expiry warning
- [x] Dialog verify button loading state
- [x] Dialog accessibility attributes
- [x] Dialog error alerts role="alert"
- [x] Dialog concurrent renders

---

## ISSUE 3: Notification Delivery Diagnostics

### Files
- [x] `lib/api/notifications.ts` - API client
- [x] `lib/notifications/reason-codes.ts` - Reason code allowlist
- [x] `components/notifications/delivery-diagnostics.tsx` - Table component
- [x] `lib/api/notifications.test.ts` - API tests
- [x] `lib/notifications/reason-codes.test.ts` - Reason code tests
- [x] `components/notifications/delivery-diagnostics.test.tsx` - Component tests
- [x] `app/settings/notifications/page.tsx` - Integration page

### Verification Requirements
- [x] Fetch delivery history from API
- [x] POST retry with idempotency key
- [x] Reason code allowlist: invalid_address, rate_limited, etc.
- [x] Unknown codes get generic message
- [x] Recipient masking: first 3 + last 3 chars
- [x] Table shows: timestamp, channel, recipient, status, reason, action
- [x] Retry button only on failed attempts
- [x] Never show tokens or provider text
- [x] Stale > 1h detection and display
- [x] Suppress delivery status shown
- [x] 401 Unauthorized handling
- [x] Bearer token detection and rejection (fail-closed)
- [x] Concurrent retry prevention (Set-based)
- [x] Double-submit prevented

### Test Coverage
- [x] Fetch successful
- [x] Fetch network error
- [x] Fetch 401 Unauthorized
- [x] Fetch other HTTP errors
- [x] Retry successful
- [x] Retry 401 Unauthorized
- [x] Retry 409 Conflict
- [x] Retry other HTTP errors
- [x] Reason code for known codes
- [x] Reason code for unknown codes
- [x] Known code check
- [x] Unknown code check
- [x] All reason codes have descriptions
- [x] Component displays table
- [x] Component masks email recipient
- [x] Component masks phone recipient
- [x] Component shows human-readable reasons
- [x] Component shows retry button for failed
- [x] Component hides retry button for success
- [x] Component handles retry click
- [x] Component shows loading
- [x] Component displays error
- [x] Component handles suppressed status
- [x] Component detects stale data
- [x] Component rejects bearer token
- [x] Component shows empty state
- [x] Component prevents double-submit
- [x] Component displays multiple channels
- [x] Multiple channels (email, sms, push)
- [x] Each reason code displayed
- [x] Unknown code handling
- [x] Suppressed state display
- [x] Masked recipients
- [x] 401 handling
- [x] Stale boundary
- [x] Concurrent operations
- [x] Accessibility

---

## ISSUE 4: SCIM Provisioning Dashboard

### Files
- [x] `lib/api/provisioning.ts` - API client
- [x] `lib/provisioning/status-codes.ts` - Health status helpers
- [x] `lib/provisioning/authorization.ts` - Admin authorization
- [x] `components/provisioning/dashboard.tsx` - Dashboard component
- [x] `lib/api/provisioning.test.ts` - API tests
- [x] `lib/provisioning/status-codes.test.ts` - Status code tests
- [x] `lib/provisioning/authorization.test.ts` - Authorization tests
- [x] `components/provisioning/dashboard.test.tsx` - Component tests
- [x] `app/settings/provisioning/page.tsx` - Integration page

### Verification Requirements
- [x] Health badge: healthy|degraded|down
- [x] Health description display
- [x] Color-coded by health status
- [x] Outcome counts: created, updated, deleted, unchanged
- [x] Conflicts list with type and description
- [x] Quarantine list with reason and timestamp
- [x] Resync button with confirmation dialog
- [x] Admin-only resync check
- [x] Stale > 15m detection
- [x] Bearer token rejection (fail-closed)
- [x] Raw attributes rejection (fail-closed)
- [x] Fail closed on suspicious content
- [x] Idempotency key on resync
- [x] 409 Conflict (already syncing) handling
- [x] Button disabled during sync
- [x] Concurrent resync prevention

### Test Coverage
- [x] Fetch status successful
- [x] Fetch status 401 Unauthorized
- [x] Fetch status other HTTP errors
- [x] Resync successful
- [x] Resync 401 Unauthorized
- [x] Resync 403 Forbidden
- [x] Resync 409 Conflict
- [x] Resync idempotency key included
- [x] Health description for healthy
- [x] Health description for degraded
- [x] Health description for down
- [x] Health color class for healthy
- [x] Health color class for degraded
- [x] Health color class for down
- [x] Suspicious content detection (bearer token)
- [x] Suspicious content detection (raw attributes)
- [x] Suspicious content detection (provider config)
- [x] Clean response allowed
- [x] Nested suspicious content detected
- [x] Authorization view permission
- [x] Authorization resync admin-only
- [x] Authorization resync non-admin denied
- [x] Component displays health
- [x] Component displays outcome counts
- [x] Component displays degraded status
- [x] Component displays down status
- [x] Component displays conflicts
- [x] Component displays quarantine
- [x] Component shows resync button
- [x] Component shows confirmation dialog
- [x] Component triggers resync on confirm
- [x] Component disables button during sync
- [x] Component detects stale data
- [x] Component rejects bearer token
- [x] Component rejects raw attributes
- [x] Component shows loading
- [x] Component shows error
- [x] Component prevents double-submit
- [x] Component displays resync bounds

---

## Final Checklist

### Code Quality
- [x] No unnecessary boilerplate
- [x] Minimal essential code only
- [x] Follows existing project patterns
- [x] Uses Zod for validation
- [x] Error handling on all API calls
- [x] Concurrent operation prevention
- [x] Fail-closed for security (no rendering on suspicious content)

### Testing
- [x] Unit tests for all logic
- [x] Component tests for all UI
- [x] Edge case boundary tests
- [x] Concurrent operation tests
- [x] Error state tests
- [x] Accessibility tests
- [x] 72 total tests across 4 issues

### Integration
- [x] About page wired to ProvenanceViewer
- [x] Settings security page created
- [x] Settings notifications page created
- [x] Settings provisioning page created
- [x] All components client-side ("use client")
- [x] Use existing UI patterns (borders, colors, spacing)

### Accessibility
- [x] Semantic HTML
- [x] ARIA attributes for interactive elements
- [x] Role="alert" for errors
- [x] Focus management (dialogs, focus traps)
- [x] Keyboard navigation support
- [x] Color + text indicators

### Security
- [x] Data masking (recipients, signatures)
- [x] Token detection and rejection
- [x] Exact field matching (not partial)
- [x] Boundary condition validation
- [x] Concurrent operation prevention
- [x] Admin-only operation enforcement
- [x] Idempotency key on mutations
