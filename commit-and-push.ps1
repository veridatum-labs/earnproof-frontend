# EarnProof Frontend - Commit and Push All Four Feature Branches
# PowerShell script - Run from earnproof-frontend directory
# Usage: .\commit-and-push.ps1

Write-Host "🚀 Starting commit and push for 4 feature branches..." -ForegroundColor Cyan
Write-Host ""

# Function to handle git operations
function Invoke-GitOperation {
    param(
        [string]$Branch,
        [string]$CommitMessage,
        [string]$Description
    )
    
    Write-Host "📦 $Description" -ForegroundColor Yellow
    
    & git checkout $Branch
    if ($LASTEXITCODE -ne 0) { throw "Failed to checkout $Branch" }
    
    & git add .
    if ($LASTEXITCODE -ne 0) { throw "Failed to stage changes" }
    
    & git commit -m $CommitMessage
    if ($LASTEXITCODE -ne 0) { throw "Failed to commit" }
    
    & git push -u origin $Branch
    if ($LASTEXITCODE -ne 0) { throw "Failed to push $Branch" }
    
    Write-Host "✅ Pushed $Branch" -ForegroundColor Green
    Write-Host ""
}

try {
    # Branch 1: Provenance Viewer
    $msg1 = @"
feat(provenance): add signed release provenance viewer with verification

- Schema: ProvenanceV1 with explicit version for forward compatibility
- Verification: Trusted signer allowlist (releases@, security@), 90-day freshness
- Digest validation: sha256:64-hex-chars format
- Fail-closed: Any validation error prevents verified state
- Display: Plain text only, sensitive fields truncated
- Accessibility: Semantic HTML, role=alert, error/success states
- Tests: 11 cases covering matching, mismatches, bad signature, stale, concurrent
"@
    Invoke-GitOperation `
        -Branch "feat/build-signed-release-provenance-viewer" `
        -CommitMessage $msg1 `
        -Description "Branch 1: Signed Release Provenance Viewer"

    # Branch 2: Step-Up Auth
    $msg2 = @"
feat(auth): add step-up authentication challenge and grant flow

- Challenge schema: Explicit method/scope/expiry validation with Zod
- Grant model: Memory-only storage, bound to challenge ID and action
- Clock skew: 30-second tolerance for timestamp validation
- Security: No localStorage, exact matching required, fail-closed on mismatch
- Dialog: Focus trap, keyboard management (Escape), auto-disable on expiry
- Grant manager: Prevents reuse across actions, clears on unmount
- Hooks: useStepUpAuth() manages challenge fetch and grant lifecycle
- Tests: 9 cases covering valid flow, expired, replayed, failed auth, keyboard, a11y
"@
    Invoke-GitOperation `
        -Branch "feat/add-step-up-authentication-reason-and-expiry-dialog" `
        -CommitMessage $msg2 `
        -Description "Branch 2: Step-Up Authentication Dialog"

    # Branch 3: Notification Diagnostics
    $msg3 = @"
feat(notifications): add delivery diagnostics with reason codes and masking

- Reason codes: Allowlisted mapping (8 codes), unknown → safe fallback
- Channels: email, sms, push, webhook (allowlisted enum)
- Masking: All recipient addresses masked (***@example.com or ***-1234)
- Stale threshold: Data > 1 hour old marked stale with refresh button
- Retry: Only offered for server-eligible attempts, button disabled while pending
- Security: No provider payloads/tokens logged, fail-closed on unmasked values
- API: fetchDeliveryHistory(), retryDelivery(), sendTestDelivery()
- Tests: 8 cases covering channels, codes, masking, stale, retry, unauth, a11y
"@
    Invoke-GitOperation `
        -Branch "feat/build-notification-delivery-diagnostics" `
        -CommitMessage $msg3 `
        -Description "Branch 3: Notification Delivery Diagnostics"

    # Branch 4: Provisioning Dashboard
    $msg4 = @"
feat(provisioning): add SCIM sync dashboard with status, diagnostics, resync

- Health status: Allowlisted values (healthy, degraded, down) with labels
- Outcomes: 5-metric grid (users created, updated, deactivated, skipped, failed)
- Resync: Confirmation dialog, idempotency key, authorization re-check on submit
- Stale threshold: Data > 15 minutes old with last-sync timestamp display
- Security: Bearer tokens/raw attributes never rendered, admin-only
- Authorization: 401/403 responses show unauthorized with no data leaked
- In-progress: Button disabled and labeled when resyncInProgress: true
- Tests: 8 cases covering health states, metrics, resync, auth, stale, a11y
"@
    Invoke-GitOperation `
        -Branch "feat/add-scim-provisioning-sync-dashboard" `
        -CommitMessage $msg4 `
        -Description "Branch 4: SCIM Provisioning Sync Dashboard"

    # Verify all branches
    Write-Host "📋 Verifying all branches are tracking remote..." -ForegroundColor Cyan
    & git branch -v
    
    Write-Host ""
    Write-Host "🎉 All 4 branches committed and pushed successfully!" -ForegroundColor Green
    Write-Host ""
    Write-Host "Next steps:" -ForegroundColor Yellow
    Write-Host "1. Create pull requests on GitHub/GitLab"
    Write-Host "2. Run npm test, npm run lint, npm run build to verify"
    Write-Host "3. Request reviews from team"
    Write-Host "4. Merge to develop when approved"
}
catch {
    Write-Host "❌ Error: $_" -ForegroundColor Red
    exit 1
}
