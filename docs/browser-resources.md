# Third-party browser resources inventory and gating

This document describes how EarnProof Frontend inventories and gates external resources that reach the browser — scripts, fonts, connections, and frames from origins outside the deployment.

## Scope

A "third-party browser resource" is any external origin accessed by the browser:
- **Scripts**: Remote JavaScript executed with page privileges
- **Fonts**: Remote typefaces loaded via `@font-face` or similar
- **Connections**: API calls to external origins (WebSocket, fetch, XHR)
- **Frames**: External pages embedded with `<iframe>`
- **Images**: Remote images loaded via `<img>` or CSS background

This does not include:
- Self-hosted resources (same origin as the deployment)
- Inline scripts with per-request nonces (blocked by CSP anyway)
- Data URLs or Blob URLs (also restricted by CSP)

## Policy

**Every third-party origin must be explicitly approved before it reaches the browser.**

Approval requires:
1. **Justification**: Why this origin is necessary for the application
2. **Rationale**: Operational context (e.g., "Stellar ledger queries", "Performance telemetry")
3. **CSP directive mapping**: Which Content Security Policy directive permits this origin
4. **Reviewed and documented**: In `config/browser-resources.ts` with comments explaining the trust decision

Unapproved origins are:
- **Blocked by CSP** (`default-src 'self'` and restrictive per-directive rules)
- **Rejected in CI** by the resource inventory validator
- **Never silently loaded**: Discovery of an unapproved origin fails the build

## Approved origins

The current approved set is defined in `config/browser-resources.ts`. Run:

```bash
npm run security:inventory-browser-resources
```

Output will show:
- All detected external origins in the production build
- Whether each is approved
- Files where each origin is referenced

**Example approved origins:**

| Origin | Type | Purpose | CSP Directive |
| --- | --- | --- | --- |
| `self` (app.earnproof.com) | script | Next.js runtime & app bundle | `script-src` |
| `self` (app.earnproof.com) | connect | Same-deployment API calls | `connect-src` |
| `api.earnproof.com` | connect | Proof creation & verification API | `connect-src` |
| `horizon-testnet.stellar.org` | connect | Stellar ledger queries (read-only) | `connect-src` |
| `vitals.example.com` | connect | Web Vitals telemetry (opt-in, fire-and-forget) | `connect-src` |

## Adding a new external origin

Before adding a third-party origin:

1. **Verify it is necessary.** Could this be replaced with a self-hosted or build-time solution?

2. **Document the rationale** in a comment:
   ```typescript
   {
     origin: "https://example.com",
     type: "connect",
     justification: "Provides X functionality that Y cannot",
     cspDirective: "connect-src",
     rationale: "Required for user authentication",
   }
   ```

3. **Update `config/browser-resources.ts`** with the new entry

4. **Run the validation script** to ensure no unintended origins are exposed:
   ```bash
   npm run build
   npm run security:inventory-browser-resources
   ```

5. **Run tests** to ensure the approval takes effect:
   ```bash
   npm run test -- tests/security/browser-resources.test.ts
   ```

6. **Include in PR description** why this origin is trusted and cannot be avoided

## Relationship with CSP headers

Content Security Policy is the browser's enforcement layer. This inventory is the control layer.

**CSP controls what the browser will execute; this inventory controls what should be approved.**

If an origin appears in discovered resources but is not in `config/browser-resources.ts`:
1. CSP may still block it (default behavior)
2. The build will fail (validation script rejects it)
3. The developer must decide: approve it or remove the dependency

If an origin is approved here but CSP does not permit it:
1. The browser will block it
2. CSP violation reports will be generated
3. This is a configuration error (approval and CSP must stay in sync)

The build validation ensures they stay synchronized.

## Testing

### Unit tests

```bash
npm run test -- tests/security/browser-resources.test.ts
```

Covers:
- All approved resources have required metadata
- Approved origins map to CSP directives
- Environment-specific origins (app URL, API URL, Web Vitals endpoint) are handled
- No duplicates within resource types

### Integration tests

The resource inventory script runs during build validation:

```bash
npm run build
npm run security:inventory-browser-resources
```

This scans the production bundle for external references and validates them against the approved list.

## Related

- [Content Security Policy diagnostics](./csp-violation-diagnostics.md): Operator view of CSP violations
- [Security headers configuration](./docs/security-headers.md) [internal]: CSP header construction
- [Dependency policy](./dependency-policy.md): npm package approval (complementary to browser resources)

## Regressions

- **New unapproved origin appears in build**: Resource inventory scan will fail CI. Add to approved list or trace the new dependency back to its source.
- **Approved origin is no longer used**: Remove from `config/browser-resources.ts` to keep the inventory clean.
- **CSP violation for an approved origin**: CSP and browser-resources.ts are out of sync. Update `config/security-headers.ts` to allow the origin in the appropriate directive.

## Boundaries

- **Maximum approved origins**: Currently uncapped, but each addition represents a trust decision. Keep the list as short as possible.
- **Wildcard origins**: Not permitted in the approved list. Every origin must be explicit.
- **Protocol-relative URLs**: Must be rewritten to `https://` at build time (the browser will upgrade per `upgrade-insecure-requests` CSP directive, but the inventory script requires explicit schemes).
- **Dynamic origins**: Env-var-driven origins (e.g., `NEXT_PUBLIC_API_URL`) are supported but must be validated at build time.

## Audit and monitoring

Operational dashboards monitor CSP violations:
- [CSP violation diagnostics](./csp-violation-diagnostics.md) shows what the browser blocked
- Violations correlated to a new release indicate a regression or misconfiguration

If CSP violations appear for an origin not in the approved list:
1. Review the violation report
2. Decide: should this origin be approved, or is it a supply-chain incident?
3. If approved, add to `config/browser-resources.ts` and redeploy
4. If not, investigate the attack surface

