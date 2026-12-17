# Browser resources CI validation

This document describes how third-party browser resource gating integrates into CI/CD and production readiness.

## Validation flow

The resource inventory validation runs as part of the production readiness check:

```bash
npm run build                                   # Build Next.js bundle
npm run security:inventory-browser-resources    # Scan for external origins
npm run validate:production                     # Full production readiness check
```

This ensures:
1. No unapproved external origins are discovered in the built code
2. All detected origins are explicitly reviewed and documented
3. The build fails early if an unreviewed dependency is introduced

## CI integration

Add to `.github/workflows/ci.yml` (or equivalent):

```yaml
- name: Build and validate resources
  run: |
    npm run build
    npm run security:inventory-browser-resources

- name: Production readiness
  run: npm run validate:production
```

If the resource validation fails:
- **Exit code 1**: One or more unapproved origins were discovered
- **Output**: Lists each origin, its file locations, and guidance to add it to `config/browser-resources.ts`
- **Developer action**: Review the new dependency, approve it with justification, or remove it

## Expected behavior

### Success

```
✓ Scanning for third-party browser resources...

✓ No external resources discovered in build output.
  or
✓ All discovered external resources are approved.
```

Exit code: 0

### Failure: unapproved origin

```
✗ Found 1 unique external origin(s):

✗ https://new-tracking.example.com
   Found in: 2 location(s)
   Files: .next/static/chunks/app-layout.js, .next/server/pages.json

✗ Resource inventory failed: 1 unapproved origin(s)

- Unapproved external origin: https://new-tracking.example.com

Add approved origins to config/browser-resources.ts and document the rationale.
```

Exit code: 1

**Fix**: Add the origin to `config/browser-resources.ts` with full justification, or trace the dependency back to its source and remove it.

## False positives

The validation script ignores:
- Localhost URLs (`http://localhost:*`)
- Example domains (`https://example.com`, `https://example.org`, etc.)
- Test/documentation domains (`.invalid`, `.test`)

These patterns are safe to leave in source code (they're never deployed).

If you see false positives for a legitimate pattern:
1. Add it to `allowedPatterns` in `scripts/security/inventory-browser-resources.mjs`
2. Document why it's safe
3. Run the validator again to confirm it's skipped

## Relationship with other checks

| Check | Scope | Trigger |
| --- | --- | --- |
| `security:malware-scan` | Known malware indicators, suspicious config patterns | Every commit (pre-commit hook) |
| `security:verify-lockfile` | npm lockfile integrity | Every commit, pre-merge |
| `security:scan-bundle` | Hardcoded secrets in bundle | Build validation |
| `security:inventory-browser-resources` | Unapproved external origins | Build validation |
| `validate:production` | Full readiness (includes all above) | Pre-deployment, CI |

All are part of a defense-in-depth approach; a failure in any one blocks deployment.

## Monitoring after deployment

After a resource approval is deployed:

1. **Verify CSP alignment**: Check that `config/security-headers.ts` includes the new origin in the appropriate directive. If CSP blocks it anyway, CSP violation reports will spike on that release.

2. **Review CSP violations**: Use the [CSP violation diagnostics](./csp-violation-diagnostics.md) operator view to monitor blocked requests. If the new origin is being blocked, update `config/security-headers.ts`.

3. **Correlate with releases**: The CSP diagnostics show which release a violation first appeared in. If a new release causes a spike in violations for the new origin, roll back or investigate.

## Troubleshooting

### "Unapproved external origin: https://..."

The build scanner found an external URL not in the approved list.

**Options:**
1. **Approve it**: Add to `config/browser-resources.ts` with justification
2. **Remove it**: Trace the dependency back to its source (usually an npm package or build plugin) and remove or replace it
3. **False positive**: If it's a test/example URL, add to `allowedPatterns`

### "Validation timed out"

The script scans `.next/static` and `.next/server`, which can be large. This is normal for the first run; subsequent runs should be faster.

If you consistently see timeouts:
1. Check disk space
2. Verify `.next/` is not corrupted (`rm -rf .next && npm run build`)
3. Try again

### No `.next/` directory

The validation script runs after `npm run build`, which creates `.next/`. If it's missing:
1. Run `npm run build` first
2. Verify the build succeeded (exit code 0)
3. Run the validation again

## Maintenance

**Keep the approved list fresh:**
- Remove entries for origins no longer used
- Update comments if rationale changes
- Review the list quarterly to catch drift

**Keep the validator updated:**
- If new patterns of false positives emerge, add them to `allowedPatterns`
- If the detection logic needs to be more precise, update the regex in `inventory-browser-resources.mjs`

