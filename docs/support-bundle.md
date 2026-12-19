# Privacy-Safe Client Support Bundles

## Overview

The support bundle feature enables users to generate diagnostic bundles for support without leaking sensitive data. Bundles are built using an **allowlist-by-construction** approach: only explicitly allowlisted fields are included. Tokens, wallet material, claims, full URLs, and local storage are excluded by design.

**Key Principle:** Exclusion is by construction, not by filtering. The builder only copies allowlisted fields into a fresh object.

## Bundle Contents

### What IS Included

- **App version** - Application version string
- **Build info** - Commit ID, build date (if available)
- **Browser info** - Browser family, major version, user agent
- **System info** - Locale, viewport dimensions, available features (Clipboard, Crypto, IndexedDB, etc.)
- **Request IDs** - Opaque request identifiers (up to 50, deduplicated)
- **Redacted failures** - Error code, HTTP status, error category, **redacted route pattern** (never full URLs or parameters), request ID, timestamp
- **Health status** - Overall system health status and timestamp

### What IS NOT Included

By construction (can never appear):

- Tokens (Bearer, JWT, API keys, session tokens)
- Wallet material (Stellar secret keys, private keys, seed phrases)
- Claim values or proof data
- Full URLs or query parameters
- Local storage, session storage, or cookies
- Private/sensitive request bodies
- Email addresses
- Authentication headers
- User identifiable information

## Builder API

### Basic Usage

```typescript
import { SupportBundleBuilder } from "@/lib/diagnostics/support-bundle-builder";

// Build a bundle
const bundle = SupportBundleBuilder.build({
  appVersion: "1.0.0",
  environment: "production",
  commitId: "abc123def456",
  buildDate: new Date(),
  requestIds: ["req-1", "req-2"],
  failures: [
    {
      code: "NETWORK_ERROR",
      status: 500,
      route: "/claims/abc123",
      requestId: "req-1",
      timestamp: new Date(),
    },
  ],
  health: {
    status: "operational",
    timestamp: new Date(),
  },
});

// Validate
SupportBundleBuilder.validate(bundle);

// Check size
SupportBundleBuilder.checkSize(bundle); // Default: 100KB

// Serialize (deterministic, stable key order)
const json = SupportBundleBuilder.serialize(bundle);
```

### Allowlist-by-Construction

The builder uses only getter functions and explicit field assignment—never clones or spreads. This ensures nothing can leak past the allowlist:

```typescript
// ❌ This would be dangerous (could leak data)
const bundle = { ...userInput };

// ✅ This is safe (allowlist only)
const bundle = {
  bundleVersion: "1",
  bundleId: generateId(),
  app: {
    version: input.appVersion,
    environment: input.environment,
  },
  // ... only allowlisted fields
};
```

### Route Redaction

URLs and routes are redacted to safe patterns before inclusion:

| Input | Output |
|-------|--------|
| `https://api.example.com/claims/abc123?token=secret` | `/claims/:id` |
| `/proofs/uuid-1234-5678-9012` | `/proofs/:uuid` |
| `/users/12345` | `/users/:id` |
| Unparseable | `unknown` |

**Rules:**
- Protocol, host, and port are removed
- Query strings and fragments are removed
- Numeric IDs are replaced with `:id`
- UUIDs are replaced with `:uuid`

### Secret Detection (Backstop Guard)

Before serialization, the bundle is scanned for secret patterns:

- JWT tokens (starts with `ey`)
- Stellar secret keys (`S` + 55 base32 chars)
- Stellar public keys (`G` + 55 base32 chars, but allowed since they're public)
- URLs with protocol
- Email addresses
- Mnemonic-like sequences (12+ words)

If any secret is detected, bundle generation fails with an error. This is a **backstop guard**—the allowlist is the primary control.

## UI Component

### Dialog Workflow

```tsx
import { SupportBundleDialog } from "@/components/support/support-bundle-dialog";

function SettingsPage() {
  const [showDialog, setShowDialog] = useState(false);

  return (
    <>
      <button onClick={() => setShowDialog(true)}>
        Download Support Bundle
      </button>

      {showDialog && (
        <SupportBundleDialog
          appVersion={APP_VERSION}
          environment={ENVIRONMENT}
          onClose={() => setShowDialog(false)}
        />
      )}
    </>
  );
}
```

### Workflow Steps

1. **Trigger** - User clicks "Create Support Bundle"
2. **Generating** - Bundle is built, validated, and checked for size
3. **Review** - User sees:
   - Full bundle contents as JSON (read-only, `<pre>` element)
   - List of included fields
   - List of excluded fields (tokens, secrets, etc.)
4. **Confirm** - User explicitly confirms: "I have reviewed this bundle and confirm it is safe to share"
5. **Action** - User chooses:
   - **Download** - Saves as `support-bundle-<id>.json` file
   - **Copy** - Copies JSON to clipboard with status message
6. **Success** - Confirmation and close

### Key Features

- **Non-Reusable:** Regenerating invalidates the previous bundle's confirmation
- **Non-Editable:** No editing allowed; user can only regenerate
- **Bound to Generation:** Each bundle includes its `generatedAt` timestamp and unique `bundleId`
- **Size-Aware:** Errors if bundle exceeds limit (default 100KB)
- **No Auto-Send:** Bundle never uploads automatically; user has full control

## Accessibility

- Semantic HTML: `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `aria-label`
- Live regions: `aria-live="polite"` for status messages
- Keyboard operable: All controls accessible via Tab/Enter
- Focus management: Focus moves to review heading after generation
- Color independence: Status messages use text, not color alone
- Responsive: Long JSON wraps properly; scrollable on small screens

## Security Considerations

1. **Allowlist-by-Construction:** No cloning or spreading; only fresh objects
2. **No Dynamic Reads:** Never reads from `localStorage`, `sessionStorage`, cookies, IndexedDB, or DOM
3. **Safe Serialization:** Deterministic JSON with stable key order prevents tampering detection
4. **Backstop Guard:** Serialized bundle scanned for secret patterns before export
5. **Logging:** Bundle generation and export are not logged
6. **No Automation:** User must explicitly confirm and choose download/copy; no auto-send

## Testing

### Unit Tests (Builder)

```bash
npm test -- lib/diagnostics/__tests__/support-bundle-builder.test.ts
```

Covers:
- Allowlist enforcement (only included fields appear)
- Exclusion by construction (secrets never appear)
- Route redaction (URLs → patterns)
- Size enforcement
- Deterministic serialization
- Secret detection (JWT, Stellar keys, URLs, emails, mnemonics)
- Validation schema

### Component Tests (React Testing Library)

```bash
npm test -- components/support/__tests__/support-bundle-dialog.test.tsx
```

Covers:
- Dialog workflow (trigger → generate → review → download/copy)
- Confirmation gating (Download/Copy disabled until confirmed)
- File download and clipboard copy
- Error handling and retry
- Accessibility (ARIA labels, focus management)
- XSS prevention (literal rendering of JSON)

## Compatibility & Versioning

### Schema Version

Current: `bundleVersion: "1"`

If the schema changes in the future:
1. Increment `bundleVersion`
2. Document breaking changes
3. Backend or support tool handles migration
4. Frontend continues to generate current version

### Fallback

If bundle generation fails:
- Generic error message: "Failed to generate support bundle"
- Retry option available
- User can try again or use alternative support method

## Size Management

### Default Limits

- **Max bundle size:** 100 KB (can be configured)
- **Max request IDs:** 50 (deduplicated, latest first)
- **Max failures:** Unlimited but trimmed by size limit

### Troubleshooting Large Bundles

If a bundle exceeds the size limit:
1. Reduce number of captured failures (older ones are trimmed)
2. Reduce number of request IDs
3. Clear failures that are not relevant
4. Create separate bundles for different issues

## Operational Evidence

- Builder: `lib/diagnostics/support-bundle-builder.ts`
  - `build()` - Constructs bundle via allowlist
  - `validate()` - Validates schema
  - `serialize()` - Deterministic JSON
  - `checkSize()` - Enforces size limit
  - `guardAgainstSecrets()` - Backstop detection
- Component: `components/support/support-bundle-dialog.tsx`
  - Full workflow: trigger → generate → review → download/copy
- Tests: Comprehensive coverage of exclusion, secrets, serialization
- Fixtures: 3 synthetic test bundles with no secrets

## Limitations

1. **Local Generation Only:** No backend involved (unless upload endpoint added later)
2. **No Sensitive Data:** Intentionally excludes claim values, URLs, tokens (by design)
3. **Limited History:** Captures current state; not historical
4. **User-Initiated:** User must manually trigger bundle generation
5. **No Encryption:** Bundle is plaintext JSON; encourage user to send over secure channels

## Future Enhancements

- Backend endpoint (`POST /support/bundles`) to accept and store bundles
- Automatic collection of failures (error boundary integration)
- Request ID tracking throughout the app
- Health check results integration
- Optional anonymization (UUID for user instead of ID)
