# Touch Targets and Pointer Gesture Alternatives

This document describes the accessibility requirements and implementation for touch targets and pointer gesture alternatives in EarnProof.

## Overview

According to WCAG 2.5.5 (Target Size), all interactive elements must be at least 44×44 CSS pixels in size (iOS guideline) or 48×48 (Android guideline). We use 44×44 as our minimum across all platforms.

Additionally, every user action must have multiple input methods available:
- **Keyboard alternative**: Every action is completable via keyboard (Tab, Enter, Space, Escape)
- **Single-pointer alternative**: Every action is completable with a single mouse/touch pointer
- **No multi-pointer required**: Core workflows do not require simultaneous multi-touch gestures

## Requirements

### 1. Touch Target Sizing

All interactive controls must meet minimum target size:
- **Minimum size**: 44×44 CSS pixels
- **Applies to**: buttons, links, form inputs, disclosure toggles, menu items
- **Exemptions**: Intentionally hidden elements (skip links, sr-only inputs), collapsed content

**Implementation**:
```css
/* Tailwind classes ensure minimum padding */
button, a, input, select, textarea {
  min-height: 2.75rem; /* 44px at 16px base */
  min-width: 2.75rem;
}

/* Or with explicit padding */
.target {
  padding: 0.5rem; /* at least 44px total */
}
```

**Testing**: The test suite `e2e/accessibility/touch-targets-and-gestures.spec.ts` verifies every interactive element in relevant routes meets 44×44 minimum.

### 2. Gesture Alternatives

#### Hover Affordances
Every affordance visible on hover must also be visible on keyboard focus or persistent.

**Example**: A button with no visible label on hover should:
- Display an accessible name via `aria-label` or visually
- Show a focus indicator on keyboard focus
- Provide the same information when focused

#### Drag and Drop
Core workflows should not require drag/drop interactions. Where drag is used, provide single-click/tap alternatives.

**Current state**: The proof creation flow uses buttons and checkboxes—no drag required.

#### Swipe Gestures
Mobile navigation uses keyboard trap (Escape to close) and buttons, not swipe gestures.

**Example**:
```tsx
// Good: tap button to open/close
<button onClick={() => setOpen(!open)}>Toggle Navigation</button>

// Avoid: swipe-only gesture
onSwipeLeft={() => setOpen(false)} // must have alternative
```

#### Multi-pointer Gestures
Core workflows must not require simultaneous touches (pinch-to-zoom, multi-finger swipe).

**Current state**: All interactions are single-pointer. Zoom is handled by the browser/OS.

### 3. Keyboard Navigation

Every interaction must be keyboard-accessible:
- **Tab**: Move focus forward through interactive elements
- **Shift+Tab**: Move focus backward
- **Enter/Space**: Activate buttons and toggles
- **Escape**: Close modals and disclosures
- **Arrow keys**: Navigate menus and lists (where appropriate)

**Testing**: `e2e/accessibility/keyboard.spec.ts` covers core workflows.

### 4. Single-Pointer Input

Every interaction must work with a single pointer (mouse, touch, or stylus):
- **Click/tap**: Activate buttons and links
- **Type**: Enter text in form fields
- **Select**: Choose checkboxes and radio buttons
- **Scroll**: Navigate content (not drag required)

**Current state**: All form inputs accept pointer + keyboard input at any time.

## Implementation Guidelines

### Button and Link Sizing

Always ensure buttons and links have adequate padding:

```tsx
// Good: 44px minimum
export function Button({ children, ...props }) {
  return (
    <button
      className="px-3 py-2.5 min-h-11 min-w-11 rounded" // 44px minimum
      {...props}
    >
      {children}
    </button>
  );
}

// Avoid: too small
<button className="px-1 py-1">Click</button> // ~24px, too small
```

### Mobile Navigation

Use keyboard traps and buttons, not gesture-based interactions:

```tsx
// Good: button to open/close
<button
  aria-expanded={isOpen}
  aria-controls="navigation"
  onClick={() => setOpen(!open)}
>
  Toggle Navigation
</button>

<nav id="navigation" role="dialog" aria-modal="true">
  {/* navigation items */}
  <button onClick={() => setOpen(false)}>Close</button>
</nav>

// Handle Escape key
useEffect(() => {
  const handleEscape = (e) => {
    if (e.key === "Escape") setOpen(false);
  };
  if (isOpen) {
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }
}, [isOpen]);
```

### Form Inputs

Form inputs must accept both pointer and keyboard input:

```tsx
// Good: input works with keyboard typing and pointer clicks
<input
  type="text"
  placeholder="Proof ID"
  min-width="11" // 44px minimum
  min-height="11"
/>

// Good: also accepts pointer input at any time
<input
  type="checkbox"
  aria-label="Select payment"
  min-width="11"
  min-height="11"
/>
```

### Disclosure Toggles (Accordion)

Disclosure toggles must respond to both Enter and Space:

```tsx
// Good: handles both Enter and Space
function DisclosureToggle({ isOpen, onToggle, children }) {
  return (
    <button
      aria-expanded={isOpen}
      aria-controls="content"
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          onToggle();
        }
      }}
      className="min-h-11 w-full"
    >
      {children}
    </button>
  );
}
```

## Testing Strategy

### Manual Testing

1. **Touch Target Sizing**:
   - Open DevTools and inspect each interactive element
   - Verify `getBoundingClientRect()` shows width ≥ 44 and height ≥ 44
   - Test on mobile with actual finger touches

2. **Keyboard Navigation**:
   - Tab through every interactive element on each route
   - Verify focus is visible
   - Verify all actions are completable with keyboard alone
   - Test Escape to close dialogs

3. **Single-Pointer Interaction**:
   - Disable keyboard input (use `pointer-events` CSS)
   - Verify all workflows are completable with pointer only
   - Test on touch device

4. **Hover Affordances**:
   - Inspect elements that change appearance on `:hover`
   - Verify focus state matches hover state
   - Verify all information is available without hover

### Automated Testing

The E2E accessibility suite includes:

- `touch-targets-and-gestures.spec.ts`: Programmatic verification of:
  - 44×44 minimum target sizes
  - Keyboard and single-pointer paths for all interactions
  - Hover alternatives with focus
  - Gesture alternatives
  - Authorization and privacy guarantees maintained

Run the tests:

```bash
npm run test:e2e:a11y
```

This includes the new `touch-targets-and-gestures.spec.ts` suite.

## Common Mistakes to Avoid

### 1. Hover-Only Information
❌ Bad: Information only appears on hover
```tsx
<button className="invisible on-hover:visible">Info</button>
```

✅ Good: Information is persistent or available on focus
```tsx
<button aria-label="Info">?</button>
```

### 2. Too-Small Targets
❌ Bad: Small icon buttons without padding
```tsx
<button className="p-0.5">×</button> // ~16px
```

✅ Good: Adequate padding for 44×44 minimum
```tsx
<button className="p-2.5">×</button> // 44px
```

### 3. Gesture-Only Interactions
❌ Bad: Swipe gesture with no alternative
```tsx
<Swipe onSwipeLeft={() => goBack()} />
```

✅ Good: Button with keyboard and pointer alternatives
```tsx
<button onClick={() => goBack()}>Back</button>
```

### 4. Multi-Pointer Required
❌ Bad: Requires pinch-to-zoom for form input
```tsx
{/* form is too wide for zoom level, requires pinch */}
```

✅ Good: Content reflows at all zoom levels
```tsx
{/* form reflows responsively at 44px input min-width */}
```

### 5. Disabled State Not Clear
❌ Bad: Disabled state is not visually distinct
```tsx
<button disabled>Create</button> {/* looks the same */}
```

✅ Good: Disabled state is obvious
```tsx
<button disabled className="opacity-50 cursor-not-allowed">Create</button>
```

## References

- **WCAG 2.5.5 Target Size**: https://www.w3.org/WAI/WCAG21/Understanding/target-size.html
- **WCAG 2.1.1 Keyboard**: https://www.w3.org/WAI/WCAG21/Understanding/keyboard.html
- **WCAG 2.1.4 Character Key Shortcuts**: https://www.w3.org/WAI/WCAG21/Understanding/character-key-shortcuts.html
- **iOS Human Interface Guidelines**: https://developer.apple.com/design/human-interface-guidelines/ios
- **Material Design**: https://material.io/design/usability/accessibility.html

## Related Files

- `e2e/accessibility/touch-targets-and-gestures.spec.ts`: Test suite
- `e2e/accessibility/keyboard.spec.ts`: Keyboard navigation tests
- `e2e/accessibility/mobile-safe-areas.spec.ts`: Mobile layout tests
- `e2e/accessibility/zoom-reflow.spec.ts`: Zoom and reflow tests
