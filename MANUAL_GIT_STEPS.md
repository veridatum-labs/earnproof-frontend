# Manual Git Steps - Commit & Push All 4 Branches

Since the PowerShell environment is experiencing issues, follow these steps manually in your terminal or Git GUI.

---

## Option 1: Using PowerShell Script

```powershell
# From the earnproof-frontend directory
.\commit-and-push.ps1
```

This will execute all commits and pushes automatically.

---

## Option 2: Using Bash Script

```bash
# From the earnproof-frontend directory
bash commit-and-push.sh
```

This will execute all commits and pushes automatically.

---

## Option 3: Manual Steps (If scripts don't work)

Run these commands one at a time in your terminal or Git GUI:

### **Branch 1: Signed Release Provenance Viewer**

```bash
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
```

### **Branch 2: Step-Up Authentication Dialog**

```bash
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
```

### **Branch 3: Notification Delivery Diagnostics**

```bash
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
```

### **Branch 4: SCIM Provisioning Sync Dashboard**

```bash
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
```

### **Verify All Branches**

```bash
git branch -v
```

You should see output like:
```
  develop                                    abc1234 [origin/develop] ...
  feat/build-signed-release-provenance-viewer def5678 [origin/...] ...
  feat/add-step-up-authentication-reason-and-expiry-dialog ghi9012 [origin/...] ...
  feat/build-notification-delivery-diagnostics jkl3456 [origin/...] ...
  feat/add-scim-provisioning-sync-dashboard mno7890 [origin/...] ...
```

---

## Verification Checklist

After all pushes complete:

- [ ] All 4 branches show `[origin/...]` in `git branch -v`
- [ ] No merge conflicts
- [ ] All commits have proper messages
- [ ] No staging errors reported

---

## Next Steps

1. **View on GitHub/GitLab**:
   - Go to your repository
   - Switch to each branch to verify files
   - Check commit history

2. **Create Pull Requests** (Optional):
   - Go to repository
   - Create PR from each feature branch to `develop`
   - Add description from commit message

3. **Run Tests**:
   ```bash
   npm test -- lib/provenance components/security/provenance-viewer
   npm test -- lib/auth/step-up components/auth/step-up
   npm test -- lib/api/notifications lib/notifications components/notifications/delivery
   npm test -- lib/api/provisioning lib/provisioning components/provisioning
   ```

4. **Full Validation**:
   ```bash
   npm run lint
   npm run build
   npm run test:e2e:a11y
   ```

---

## Troubleshooting

### "File already exists" error
Run: `git status` to check what's staged, then proceed with commit

### Push rejected
Ensure you have push permissions to the repository

### Merge conflicts
You shouldn't have any since these are new branches, but if you do:
- `git status` to see conflicts
- Resolve conflicts in editor
- `git add .`
- `git commit`

---

## Git GUI Alternative

If you prefer using a Git GUI (GitHub Desktop, GitKraken, Sourcetree):

1. **Checkout each branch** via the GUI
2. **Stage all changes** (usually with "Stage all")
3. **Commit** with the message provided above
4. **Push** to origin

---

That's it! All 4 branches will be committed and pushed. 🎉
