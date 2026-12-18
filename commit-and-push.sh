#!/bin/bash

# EarnProof Frontend - Commit and Push All Four Feature Branches
# Run this script from the earnproof-frontend directory

set -e  # Exit on error

echo "🚀 Starting commit and push for 4 feature branches..."
echo ""

# Branch 1: Provenance Viewer
echo "📦 Branch 1: Signed Release Provenance Viewer"
git checkout feat/build-signed-release-provenance-viewer
git add .
git commit -m "feat(provenance): add signed release provenance viewer with verification

- Schema: ProvenanceV1 with explicit version for forward compatibility
- Verification: Trusted signer allowlist (releases@, security@), 90-day freshness
- Digest validation: sha256:64-hex-chars format
- Fail-closed: Any validation error prevents verified state
- Display: Plain text only, sensitive fields truncated
- Accessibility: Semantic HTML, role=alert, error/success states
- Tests: 11 cases covering matching, mismatches, bad signature, stale, concurrent"
git push -u origin feat/build-signed-release-provenance-viewer
echo "✅ Pushed feat/build-signed-release-provenance-viewer"
echo ""

# Branch 2: Step-Up Auth
echo "📦 Branch 2: Step-Up Authentication Dialog"
git checkout feat/add-step-up-authentication-reason-and-expiry-dialog
git add .
git commit -m "feat(auth): add step-up authentication challenge and grant flow

- Challenge schema: Explicit method/scope/expiry validation with Zod
- Grant model: Memory-only storage, bound to challenge ID and action
- Clock skew: 30-second tolerance for timestamp validation
- Security: No localStorage, exact matching required, fail-closed on mismatch
- Dialog: Focus trap, keyboard management (Escape), auto-disable on expiry
- Grant manager: Prevents reuse across actions, clears on unmount
- Hooks: useStepUpAuth() manages challenge fetch and grant lifecycle
- Tests: 9 cases covering valid flow, expired, replayed, failed auth, keyboard, a11y"
git push -u origin feat/add-step-up-authentication-reason-and-expiry-dialog
echo "✅ Pushed feat/add-step-up-authentication-reason-and-expiry-dialog"
echo ""

# Branch 3: Notification Diagnostics
echo "📦 Branch 3: Notification Delivery Diagnostics"
git checkout feat/build-notification-delivery-diagnostics
git add .
git commit -m "feat(notifications): add delivery diagnostics with reason codes and masking

- Reason codes: Allowlisted mapping (8 codes), unknown → safe fallback
- Channels: email, sms, push, webhook (allowlisted enum)
- Masking: All recipient addresses masked (***@example.com or ***-1234)
- Stale threshold: Data > 1 hour old marked stale with refresh button
- Retry: Only offered for server-eligible attempts, button disabled while pending
- Security: No provider payloads/tokens logged, fail-closed on unmasked values
- API: fetchDeliveryHistory(), retryDelivery(), sendTestDelivery()
- Tests: 8 cases covering channels, codes, masking, stale, retry, unauth, a11y"
git push -u origin feat/build-notification-delivery-diagnostics
echo "✅ Pushed feat/build-notification-delivery-diagnostics"
echo ""

# Branch 4: Provisioning Dashboard
echo "📦 Branch 4: SCIM Provisioning Sync Dashboard"
git checkout feat/add-scim-provisioning-sync-dashboard
git add .
git commit -m "feat(provisioning): add SCIM sync dashboard with status, diagnostics, resync

- Health status: Allowlisted values (healthy, degraded, down) with labels
- Outcomes: 5-metric grid (users created, updated, deactivated, skipped, failed)
- Resync: Confirmation dialog, idempotency key, authorization re-check on submit
- Stale threshold: Data > 15 minutes old with last-sync timestamp display
- Security: Bearer tokens/raw attributes never rendered, admin-only
- Authorization: 401/403 responses show unauthorized with no data leaked
- In-progress: Button disabled and labeled when resyncInProgress: true
- Tests: 8 cases covering health states, metrics, resync, auth, stale, a11y"
git push -u origin feat/add-scim-provisioning-sync-dashboard
echo "✅ Pushed feat/add-scim-provisioning-sync-dashboard"
echo ""

# Verify all branches
echo "📋 Verifying all branches are tracking remote..."
git branch -v
echo ""

echo "🎉 All 4 branches committed and pushed successfully!"
echo ""
echo "Next steps:"
echo "1. Create pull requests on GitHub/GitLab"
echo "2. Run npm test, npm run lint, npm run build to verify"
echo "3. Request reviews from team"
echo "4. Merge to develop when approved"
