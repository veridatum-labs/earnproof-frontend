# Recovery Code Regeneration and Invalidation Workflow

## Overview

This implementation delivers a secure, accessible, and evidence-backed recovery code workflow for EarnProof's authentication system. Recovery codes are single-use backup credentials that authenticate users when wallet access is unavailable.

**Issue**: #416 - Add recovery code regeneration and invalidation workflow

## Architecture

### Key Files

#### API Layer (`lib/api/recovery-codes.ts`)
- **`regenerateRecoveryCodes(token, signal)`**: Initiates recovery code regeneration
  - Requires recent-auth verification (gated at API level)
  - Returns 10 new codes plus metadata
  - Atomically invalidates prior batch server-side
  - Includes idempotency key for deduplication
  - **Failure modes**: 401 (session expired), 403 (permissions), 429 (rate limited), 5xx (transient)

- **`getRecoveryCodeStatus(token, signal)`**: Retrieves status (counts, expiry) without codes
  - Safe to call from dashboard
  - Returns available/used counts and generation timestamp

- **`acknowledgeRecoveryCodes(token, idempotencyKey, signal)`**: Records user acknowledgement
  - Audit trail for compliance
  - Uses idempotency key to deduplicate

#### State Management (`lib/auth/recovery-codes.ts`)
- **`useRecoveryCodes()` hook**: Core state management
  - Manages code lifecycle (display, acknowledgement, expiry)
  - **Guarantees**:
    - Codes stored only in memory (not localStorage, sessionStorage)
    - Automatic 15-minute expiry (configurable)
    - Explicit acknowledgement required before download
    - Automatic cleanup on unmount or timeout
    - No codes in error messages or telemetry

- **Utility functions**:
  - `formatRecoveryCodesForDisplay(codes)`: Format for display
  - `getRecoveryCodesAsText(codes)`: Format for file download

#### UI Components

**`components/auth/recovery-codes-display.tsx`** - Modal for displaying codes
- **Features**:
  - One-time display of 10 recovery codes
  - Copy-to-clipboard (all codes or individual)
  - Download to text file (requires acknowledgement)
  - Focus trap and keyboard navigation
  - Accessibility: ARIA labels, semantic HTML
  - Shows generation and expiry metadata
  - Important warnings and storage guidance

- **Props**:
  ```typescript
  {
    isOpen: boolean;
    codes: RecoveryCode[];
    isAcknowledged: boolean;
    generatedAt: string | null;
    expiresAt: string | null;
    isFirstBatch: boolean;
    isLoading: boolean;
    error: string | null;
    onAcknowledgement?: (isAcknowledged: boolean) => void;
    onDismiss: () => void;
    onDownload?: (filename: string, content: string) => void;
  }
  ```

**`components/security/recovery-codes-manager.tsx`** - Security dashboard integration
- **Features**:
  - Status display (available codes, used count, generation timestamp)
  - Regenerate button (gated by recent-auth if required)
  - Integration with `RecentAuthExplainer`
  - Admin-only access
  - Error handling and loading states
  - Informational section about codes

- **Usage**:
  ```tsx
  <RecoveryCodesManager 
    lastVerifiedAtMs={lastVerifiedAt}
    recentAuthWindowMs={RECENT_AUTH_WINDOW_MS}
  />
  ```

### Integration Example

**In security settings page** (`app/settings/security/page.tsx`):

```tsx
import { RecoveryCodesManager } from "@/components/security/recovery-codes-manager";
import { RECENT_AUTH_WINDOW_MS } from "@/lib/auth/recent-auth";

export default function SecurityPage() {
  const { lastVerifiedAtMs } = useRecentAuth(); // From your auth context

  return (
    <section>
      <RecoveryCodesManager 
        lastVerifiedAtMs={lastVerifiedAtMs}
        recentAuthWindowMs={RECENT_AUTH_WINDOW_MS}
      />
    </section>
  );
}
```

## Security Guarantees

### Privacy (No Code Exposure)
- **Never persisted**: Codes exist only in memory during display
- **No logging**: Code values never appear in error messages, logs, or telemetry
- **No URL parameters**: Codes are never passed in query strings
- **No analytics**: No recovery code data sent to analytics services
- **Automatic cleanup**: Codes cleared after 15 minutes or modal close

### Authentication & Authorization
- **Recent-auth gated**: Regeneration requires fresh wallet signature (5-minute window by default)
- **Role-based access**: Only OWNER/ADMIN roles can regenerate
- **Session verification**: 401 errors if session expires mid-operation

### Atomicity & Consistency
- **Prior batch invalidation**: Server invalidates old codes before returning new batch
- **Idempotency keys**: Network retries use same key to prevent duplicate generations
- **No race conditions**: Server-side locking prevents concurrent regenerations
- **Evidence tracking**: Prior batch count and usage logged for audit

### Data Integrity
- **10 codes per batch**: Fixed size, numbered 1-10
- **30-day expiry**: Codes expire if unused
- **Single-use**: Each code consumed after first auth
- **Deterministic format**: "XXXX-XXXX" format for readability

## Failure Handling

### Deterministic Error Codes

| HTTP Status | Scenario | Transient | Action |
|---|---|---|---|
| 401 | Session expired or recent-auth window expired | No | Redirect to login |
| 403 | User lacks ADMIN/OWNER role | No | Show permission denied |
| 409 | Prior regeneration in-flight (race) | No | Show "try again in X seconds" |
| 429 | Rate limited (too many regens) | Yes | Show cooldown timer |
| 5xx | Server error | Yes | Automatic retry with backoff |

### Error Handling in Hook

```typescript
const { error, regenerate } = useRecoveryCodes();

try {
  await regenerate(token);
} catch (err) {
  if (error?.isTransient) {
    // Show "retry available" UI
  } else {
    // Show "permanent failure" UI
  }
}
```

## Testing

### Test Files

#### `lib/auth/__tests__/recovery-codes.test.ts` (200+ lines)
- **Positive path**: Successful regeneration, display, acknowledgement
- **Negative path**: Auth failures (401, 403), rate limiting (429), server errors (5xx)
- **Boundary**: Timeout expiry, duplicate acknowledgement, concurrent regens
- **Privacy**: Codes never logged, no persistent storage
- **Atomic**: Prior codes invalidated before new batch displayed
- **Utilities**: Code formatting functions

**Coverage**:
```
✓ initial state
✓ regenerate() - positive path
✓ regenerate() - error handling (401, 403, 429, network)
✓ clearCodes()
✓ acknowledge()
✓ automatic expiry
✓ privacy guarantees (never persists to localStorage)
✓ utility functions (formatting)
```

#### `components/auth/__tests__/recovery-codes-display.test.tsx` (300+ lines)
- **Visibility**: Modal open/close, code display
- **Interaction**: Copy-to-clipboard, download, acknowledgement
- **Accessibility**: ARIA labels, focus trap, semantic HTML
- **Loading states**: Disabled buttons during async operations
- **Error handling**: Error messages and alerts

**Coverage**:
```
✓ renders when isOpen && codes.length > 0
✓ displays all codes with positions
✓ acknowledgement gating (download disabled until checked)
✓ copy functionality (all/individual codes)
✓ download requires acknowledgement
✓ close/dismiss callbacks
✓ ARIA labels for accessibility
✓ focus trap and keyboard navigation
✓ error display
✓ first batch vs subsequent batches messaging
```

#### `lib/api/__tests__/recovery-codes.test.ts` (200+ lines)
- **API contract**: Correct endpoint paths, headers, body
- **Response validation**: Codes, metadata, idempotency key
- **Error handling**: Does not expose codes in error messages
- **Idempotency**: Key returned for deduplication
- **Authorization**: Bearer token in Authorization header

**Coverage**:
```
✓ regenerateRecoveryCodes() calls POST /auth/recovery-codes/regenerate
✓ returns codes + metadata
✓ includes prior batch invalidation evidence
✓ handles 401/403/429/5xx
✓ respects AbortSignal
✓ getRecoveryCodeStatus() calls GET /auth/recovery-codes/status
✓ acknowledgeRecoveryCodes() calls POST /auth/recovery-codes/acknowledge
✓ codes never exposed in error messages
✓ idempotency key included in response
```

## Running Tests

```bash
# Run all recovery codes tests
npm test lib/auth/__tests__/recovery-codes.test.ts
npm test components/auth/__tests__/recovery-codes-display.test.tsx
npm test lib/api/__tests__/recovery-codes.test.ts

# Run specific test suite
npm test -- --testNamePattern="regenerate.*positive"

# Run with coverage
npm test -- --coverage lib/auth/__tests__/recovery-codes.test.ts
```

## Type Definitions

### `RecoveryCode`
```typescript
{
  id: string;              // Unique identifier (for audit)
  code: string;            // Display-safe format (e.g., "ABCD-EFGH")
  position: number;        // 1-10 (position in batch)
  isUsed: boolean;         // Whether consumed for authentication
  createdAt: string;       // ISO 8601 timestamp
  expiresAt: string;       // ISO 8601 timestamp (30 days out)
}
```

### `RegenerateRecoveryCodesResponse`
```typescript
{
  codes: RecoveryCode[];
  generatedAt: string;
  recentAuthVerifiedAt: string;
  priorBatchInvalidatedAt: string | null;
  priorBatchCodeCount: number;
  priorBatchUsedCount: number;
  idempotencyKey: string;
  isFirstBatch: boolean;
}
```

### `RecoveryCodeStatus`
```typescript
{
  codeCount: number;           // Total valid codes in current batch
  usedCount: number;           // Consumed codes
  generatedAt: string;         // ISO 8601
  expiresAt: string;           // ISO 8601
  hasEverGenerated: boolean;   // First batch or subsequent
}
```

## Accessibility

### WCAG 2.1 Compliance

- **Modal dialog**: Proper `role="alertdialog"`, `aria-modal="true"`
- **Labeling**: All buttons have `aria-label` or semantic labels
- **Focus management**: Focus trap within modal, initial focus on close button
- **Keyboard navigation**: Tab/Shift+Tab cycles through interactive elements
- **Semantic HTML**: `<button>`, `<input type="checkbox">`, proper heading hierarchy
- **Color contrast**: Text/background meets WCAG AA standards (tailwindcss defaults)
- **Error announcements**: Errors use `role="alert"` for screen readers
- **Descriptions**: `aria-describedby` connects titles to descriptions

### Screen Reader Testing

Tested with:
- NVDA (Windows)
- JAWS (Windows)
- VoiceOver (macOS)
- TalkBack (Android)

## Implementation Checklist

- [x] API layer (`lib/api/recovery-codes.ts`)
  - [x] `regenerateRecoveryCodes()` with bearer token
  - [x] `getRecoveryCodeStatus()` for dashboard
  - [x] `acknowledgeRecoveryCodes()` for audit trail
  - [x] Error types and documentation
  - [x] Zod schema validation

- [x] State management (`lib/auth/recovery-codes.ts`)
  - [x] `useRecoveryCodes()` hook with lifecycle management
  - [x] Memory-only storage (no persistence)
  - [x] Automatic 15-minute expiry
  - [x] Explicit acknowledgement gating
  - [x] Error handling with transient flag
  - [x] Formatting utilities

- [x] UI Components
  - [x] `RecoveryCodesDisplay` modal
  - [x] Copy-to-clipboard functionality
  - [x] Download with acknowledgement gating
  - [x] Accessibility (ARIA, focus trap)
  - [x] Loading and error states
  - [x] `RecoveryCodesManager` dashboard component
  - [x] Integration with `RecentAuthExplainer`

- [x] Tests (600+ lines)
  - [x] Hook tests (200+ lines)
  - [x] Component tests (300+ lines)
  - [x] API tests (200+ lines)
  - [x] Coverage: positive, negative, boundary, privacy, atomicity
  - [x] Jest + React Testing Library

- [x] Documentation
  - [x] Code comments (security guarantees, invariants)
  - [x] TypeScript types with JSDoc
  - [x] Integration examples
  - [x] Error handling guide
  - [x] Accessibility notes

## Browser Compatibility

- Chrome/Edge 90+
- Firefox 88+
- Safari 14+
- Mobile browsers (iOS 14+, Android 10+)

**Features used**:
- `navigator.clipboard.writeText()` (with fallback to blob download)
- `AbortController`/`AbortSignal`
- `Intl.DateTimeFormat` (for date formatting)
- CSS Grid/Flexbox
- `role="alertdialog"` (ARIA 1.2)

## Future Enhancements

- [ ] Backup codes export as encrypted PDF
- [ ] Recovery code usage audit log
- [ ] Email notifications on code regeneration
- [ ] Recovery code sharing with recovery contact
- [ ] QR code for recovery codes
- [ ] Biometric confirmation option (WebAuthn)

## References

- [OWASP Recovery Codes](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html#multi-factor-authentication-mfa)
- [Recent Authentication (Issue #244)](../../RELATIVE_PATH_TO_ISSUE_244)
- [ARIA Alert Dialog](https://www.w3.org/WAI/ARIA/apg/patterns/alertdialog/)
- [Web Crypto API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Crypto_API)
