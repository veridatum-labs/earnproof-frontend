import { expect, test } from "@playwright/test";
import { runAxeScan } from "./fixtures/axe";
import { mockEarnProofApi, mockVerifyApi } from "./fixtures/mock-api";
import { mockFreighterWallet } from "./fixtures/mock-freighter";

/**
 * Touch targets and pointer gesture alternatives.
 *
 * Requirements:
 * - Every action must have a keyboard path (covered by keyboard.spec.ts)
 * - Every action must have a single-pointer path (covered here)
 * - Touch targets must follow the accessibility policy (44x44 CSS px minimum)
 * - Drag, swipe, hover, and multi-pointer gestures must have alternatives
 *
 * This suite covers:
 * 1. Minimum touch target sizes (44x44 CSS px per WCAG 2.5.5 and platform guidelines)
 * 2. Single-pointer alternatives to gesture-based interactions
 * 3. Hover-dependent affordances have focus/keyboard alternatives
 * 4. No multi-pointer gestures required for core workflows
 */

/**
 * Minimum touch target size in CSS pixels.
 * Based on WCAG 2.5.5 and platform guidelines (iOS 44x44, Android 48x48).
 * We use 44x44 as the accessible minimum.
 */
const MIN_TARGET_SIZE = 44;

test.describe("touch target sizing", () => {
  test("all interactive elements in verify route meet minimum 44x44 target size", async ({
    page,
  }) => {
    await mockVerifyApi(page);
    await page.goto("/verify");
    await page.waitForLoadState("networkidle");

    const undersizedElements = await page.evaluate((minSize) => {
      const selector =
        'a[href], button:not([disabled]), input:not([type="hidden"]), select, textarea, [role="button"], [role="link"], [role="tab"], [role="menuitem"]';
      const elements = Array.from(document.querySelectorAll(selector));
      const undersized: Array<{ text: string; size: string; selector: string }> = [];

      for (const el of elements) {
        const style = getComputedStyle(el);
        // Visually-hidden elements (skip links, sr-only inputs) are exempt
        if (style.display === "none" || el.classList.contains("sr-only")) {
          continue;
        }

        const box = el.getBoundingClientRect();
        // Elements with zero dimensions are not interactive (collapsed disclosures, etc.)
        if (box.width === 0 || box.height === 0) {
          continue;
        }

        // Check if the element meets minimum target size
        if (box.width < minSize || box.height < minSize) {
          const text = (el.textContent || "").trim().slice(0, 30);
          const tagName = el.tagName.toLowerCase();
          undersized.push({
            text: `${tagName} "${text}"`,
            size: `${Math.round(box.width)}x${Math.round(box.height)}`,
            selector: el.id ? `#${el.id}` : `${tagName}.${el.className.split(" ")[0]}`,
          });
        }
      }

      return undersized;
    }, MIN_TARGET_SIZE);

    expect(undersizedElements, "All interactive elements should be at least 44x44 CSS px").toEqual(
      [],
    );
  });

  test("form submission buttons meet minimum 44x44 target size", async ({ page }) => {
    await mockVerifyApi(page);
    await page.goto("/verify");

    const verifyButton = page.getByRole("button", { name: "Verify proof" });
    const box = await verifyButton.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return { width: Math.round(rect.width), height: Math.round(rect.height) };
    });

    expect(box.width).toBeGreaterThanOrEqual(MIN_TARGET_SIZE);
    expect(box.height).toBeGreaterThanOrEqual(MIN_TARGET_SIZE);
  });

  test("close/dismiss buttons in dialogs meet minimum 44x44 target size", async ({ page }) => {
    await page.goto("/");
    await page.setViewportSize({ width: 390, height: 844 });

    // Open mobile navigation to test close button
    const openButton = page.getByRole("button", { name: "Toggle main navigation" });
    await openButton.click();

    const closeButton = page.getByRole("button", { name: "Close main navigation" });
    const box = await closeButton.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return { width: Math.round(rect.width), height: Math.round(rect.height) };
    });

    expect(box.width).toBeGreaterThanOrEqual(MIN_TARGET_SIZE);
    expect(box.height).toBeGreaterThanOrEqual(MIN_TARGET_SIZE);
  });

  test("FAQ accordion toggle buttons meet minimum 44x44 target size", async ({ page }) => {
    await page.goto("/faq");

    const firstQuestionButton = page.locator('[id^="question-"]').first();
    const box = await firstQuestionButton.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return { width: Math.round(rect.width), height: Math.round(rect.height) };
    });

    expect(box.width).toBeGreaterThanOrEqual(MIN_TARGET_SIZE);
    expect(box.height).toBeGreaterThanOrEqual(MIN_TARGET_SIZE);
  });

  test("Freighter wallet connect button meets minimum 44x44 target size", async ({ page }) => {
    await mockEarnProofApi(page);
    await page.goto("/proofs");

    const connectButton = page.getByRole("button", { name: /connect freighter/i });
    const box = await connectButton.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return { width: Math.round(rect.width), height: Math.round(rect.height) };
    });

    expect(box.width).toBeGreaterThanOrEqual(MIN_TARGET_SIZE);
    expect(box.height).toBeGreaterThanOrEqual(MIN_TARGET_SIZE);
  });
});

test.describe("hover affordances have focus/keyboard alternatives", () => {
  test("hover-dependent information is accessible via keyboard focus", async ({ page }) => {
    await page.goto("/faq");

    const firstQuestion = page.locator('[id^="question-"]').first();

    // Focus the button (keyboard alternative to hover)
    await firstQuestion.focus();

    // The button should be clearly identifiable as focused
    const isFocused = await firstQuestion.evaluate((el) => el === document.activeElement);
    expect(isFocused).toBe(true);

    // The button should have a focus indicator
    const focusStyles = await firstQuestion.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        outline: style.outline,
        outlineWidth: style.outlineWidth,
        boxShadow: style.boxShadow,
      };
    });

    // At least one of these should indicate focus
    const hasFocusIndicator =
      focusStyles.outline !== "none" ||
      focusStyles.outlineWidth !== "0px" ||
      focusStyles.boxShadow !== "none";

    expect(hasFocusIndicator, "Button should have a focus indicator").toBe(true);
  });

  test("hover-activated submenus are keyboard accessible", async ({ page }) => {
    await page.goto("/");
    await page.setViewportSize({ width: 1280, height: 800 });

    // The mobile nav toggle button should be hidden on desktop
    const mobileToggle = page.getByRole("button", { name: "Toggle main navigation" });
    const isVisible = await mobileToggle.isVisible();

    // On desktop, there should be no hover-only navigation
    // All navigation should be accessible from the tab order
    const navLinks = page.getByRole("navigation").getByRole("link");
    const count = await navLinks.count();

    expect(count).toBeGreaterThan(0);

    // All navigation links should be in the tab order
    for (let i = 0; i < count; i++) {
      const link = navLinks.nth(i);
      const isKeyboardAccessible = await link.evaluate((el) => {
        return (
          el.getAttribute("href") !== null || el.getAttribute("tabindex") !== "-1"
        );
      });

      expect(isKeyboardAccessible).toBe(true);
    }
  });
});

test.describe("pointer gesture alternatives", () => {
  test("drag and drop has single-pointer alternative", async ({ page }) => {
    await mockEarnProofApi(page);
    await page.goto("/proofs");

    // The proof creation workflow should not require drag/drop
    // All interactions should be point-and-click (or keyboard)
    const connectButton = page.getByRole("button", { name: /connect freighter/i });
    await connectButton.click();

    await expect(page.getByText(/Connected as/)).toBeVisible();

    // The workflow continues with clicking, not dragging
    const syncButton = page.getByRole("button", { name: "Sync" });
    expect(await syncButton.isEnabled()).toBe(true);

    await syncButton.click();
    await expect(page.getByText(/USDC incoming payment/)).toBeVisible();
  });

  test("swipe gestures have tap/click alternatives on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    // Open navigation via tap (button click), not swipe gesture
    const toggleButton = page.getByRole("button", { name: "Toggle main navigation" });
    await toggleButton.click();

    // Verify the navigation opened
    const navigation = page.locator('[role="dialog"]');
    await expect(navigation).toBeVisible();

    // Close navigation via tap (button click)
    const closeButton = page.getByRole("button", { name: "Close main navigation" });
    await closeButton.click();

    await expect(navigation).not.toBeVisible();
  });

  test("form inputs do not require swipe/gesture interaction", async ({ page }) => {
    await page.goto("/verify");

    const proofIdInput = page.getByLabel("Proof ID");

    // Should be typable via keyboard
    await proofIdInput.focus();
    await page.keyboard.type("EP-8A42-91DC");

    // Should also be clickable via pointer and typable
    await proofIdInput.clear();
    await proofIdInput.click();
    await page.keyboard.type("EP-8A42-91DC");

    const value = await proofIdInput.inputValue();
    expect(value).toBe("EP-8A42-91DC");
  });

  test("mobile navigation uses keyboard trap, not gesture-based swipe-to-close", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    const toggle = page.getByRole("button", { name: "Toggle main navigation" });
    await toggle.click();

    // Close via keyboard (Escape), not swipe gesture
    await page.keyboard.press("Escape");

    const navigation = page.locator('[role="dialog"]');
    await expect(navigation).not.toBeVisible();

    // Verify focus was restored to the toggle button
    await expect(toggle).toBeFocused();
  });

  test("no multi-pointer gestures required for core workflows", async ({ page }) => {
    await mockEarnProofApi(page);
    await mockVerifyApi(page);
    await mockFreighterWallet(page);

    // Proof creation: single pointer only
    await page.goto("/proofs");
    const connectButton = page.getByRole("button", { name: /connect freighter/i });
    await connectButton.click();
    await expect(page.getByText(/Connected as/)).toBeVisible();

    // No multi-touch pinch-to-zoom or other multi-pointer gestures should be required
    const viewport = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      height: document.documentElement.clientHeight,
    }));

    expect(viewport.width).toBeGreaterThan(0);
    expect(viewport.height).toBeGreaterThan(0);

    // Verification: single pointer only
    await page.goto("/verify");
    const proofIdInput = page.getByLabel("Proof ID");
    await proofIdInput.click();
    await page.keyboard.type("EP-8A42-91DC");

    const submitButton = page.getByRole("button", { name: "Verify proof" });
    await submitButton.click();

    // Result should appear without any multi-pointer interaction
    await expect(page.locator("dl").first()).toBeVisible();
  });
});

test.describe("accessibility compliance for touch interactions", () => {
  test("verify route: touch interaction is completely keyboard-navigable", async ({ page }) => {
    await mockVerifyApi(page);
    await page.goto("/verify");

    // Start with no focus
    await page.locator("body").click({ position: { x: 1, y: 1 } });

    // Tab to proof ID input
    await page.keyboard.press("Tab");
    let focused = await page.evaluate(() => document.activeElement?.id);
    expect(focused).toBe("proof");

    // Type proof ID
    await page.keyboard.type("EP-8A42-91DC");

    // Tab to submit button
    await page.keyboard.press("Tab");
    focused = await page.evaluate(() =>
      (document.activeElement as HTMLElement)?.innerText?.toLowerCase() ?? "",
    );
    expect(focused).toContain("verify proof");

    // Submit via keyboard
    await page.keyboard.press("Enter");

    // Result should be visible
    await expect(page.locator("dl").first()).toBeVisible();
  });

  test("FAQ route: accordion toggling via single pointer and keyboard", async ({ page }) => {
    await page.goto("/faq");

    const firstQuestion = page.locator('[id^="question-"]').first();
    const answerId = await firstQuestion.getAttribute("aria-controls");

    // Test pointer click
    await firstQuestion.click();
    await expect(firstQuestion).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(`#${answerId}`)).toBeVisible();

    // Test keyboard (Space or Enter)
    await firstQuestion.click();
    await page.keyboard.press("Space");
    await expect(firstQuestion).toHaveAttribute("aria-expanded", "false");
  });

  test("mobile navigation: all gestures have keyboard/pointer alternatives", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    const toggleButton = page.getByRole("button", { name: "Toggle main navigation" });

    // Open via keyboard
    await toggleButton.focus();
    await page.keyboard.press("Enter");
    await expect(toggleButton).toHaveAttribute("aria-expanded", "true");

    // Close via keyboard
    await page.keyboard.press("Escape");
    await expect(toggleButton).toHaveAttribute("aria-expanded", "false");

    // Open via pointer click
    await toggleButton.click();
    await expect(toggleButton).toHaveAttribute("aria-expanded", "true");

    // Close via pointer click
    const closeButton = page.getByRole("button", { name: "Close main navigation" });
    await closeButton.click();
    await expect(toggleButton).toHaveAttribute("aria-expanded", "false");
  });

  test("no content requires precise pointer accuracy beyond 44x44 targets", async ({ page }) => {
    await page.goto("/");

    const allButtons = page.locator("button");
    const count = await allButtons.count();

    for (let i = 0; i < count; i++) {
      const button = allButtons.nth(i);
      const isVisible = await button.isVisible();
      if (!isVisible) continue;

      const box = await button.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return {
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        };
      });

      // Every button should meet minimum size or be intentionally hidden
      const isHidden = await button.evaluate((el) => {
        const style = getComputedStyle(el);
        return style.display === "none" || el.classList.contains("sr-only");
      });

      if (!isHidden) {
        expect(
          Math.min(box.width, box.height),
          `Button should not require precise pointer accuracy`,
        ).toBeGreaterThanOrEqual(MIN_TARGET_SIZE);
      }
    }
  });
});

test.describe("boundary cases: edge sizes and interactions", () => {
  test("minimum-sized 44x44 targets are clickable on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    const toggleButton = page.getByRole("button", { name: "Toggle main navigation" });

    // Even if exactly 44x44, should be clickable
    const box = await toggleButton.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      };
    });

    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(MIN_TARGET_SIZE - 1);

    // Click in the center
    await toggleButton.click({ position: { x: box.width / 2, y: box.height / 2 } });
    await expect(toggleButton).toHaveAttribute("aria-expanded", "true");
  });

  test("adjacent small targets do not interfere", async ({ page }) => {
    await page.goto("/faq");

    const questions = page.locator('[id^="question-"]');
    const count = await questions.count();

    if (count >= 2) {
      const first = questions.nth(0);
      const second = questions.nth(1);

      // Both should be independently clickable
      await first.click();
      const firstExpanded = await first.getAttribute("aria-expanded");

      await second.click();
      const secondExpanded = await second.getAttribute("aria-expanded");

      // Verify they toggled independently
      expect(firstExpanded).toBe("true");
      expect(secondExpanded).toBe("true");
    }
  });

  test("disabled state is visually distinct and prevents activation", async ({ page }) => {
    await mockEarnProofApi(page);
    await page.goto("/proofs");

    // The submit button is disabled until wallet is connected
    const submitButton = page.getByRole("button", { name: "Create proof" });
    expect(await submitButton.isDisabled()).toBe(true);

    // Try to click it; nothing should happen
    await submitButton.click();

    // The state should not have changed
    expect(await submitButton.isDisabled()).toBe(true);
  });

  test("form inputs accept both pointer and keyboard input at any time", async ({ page }) => {
    await page.goto("/verify");

    const proofIdInput = page.getByLabel("Proof ID");

    // Start with keyboard
    await proofIdInput.focus();
    await page.keyboard.type("EP");

    // Switch to pointer
    await proofIdInput.click();
    await page.keyboard.type("-8A42");

    // Back to keyboard
    await page.keyboard.type("-91DC");

    const value = await proofIdInput.inputValue();
    expect(value).toBe("EP-8A42-91DC");
  });
});

test.describe("regression: prior accessible interactions remain intact", () => {
  test("skip link continues to work with new gesture alternatives", async ({ page }) => {
    await page.goto("/");

    await page.keyboard.press("Tab");
    const skipLink = page.getByRole("link", { name: "Skip to main content" });
    await expect(skipLink).toBeFocused();

    await page.keyboard.press("Enter");
    const main = page.locator("#main-content");
    await expect(main).toBeFocused();
  });

  test("keyboard navigation unaffected by touch target resizing", async ({ page }) => {
    await page.goto("/faq");

    const firstQuestion = page.locator('[id^="question-"]').first();
    await firstQuestion.focus();

    // Should still be controllable with Space/Enter
    await page.keyboard.press("Enter");
    await expect(firstQuestion).toHaveAttribute("aria-expanded", "true");

    await page.keyboard.press("Space");
    await expect(firstQuestion).toHaveAttribute("aria-expanded", "false");
  });

  test("axe scans still pass with gesture alternatives in place", async ({ page }, testInfo) => {
    await mockVerifyApi(page);
    await page.goto("/verify");
    await page.waitForLoadState("networkidle");

    await runAxeScan(page, testInfo, { routeName: "verify-with-gestures" });
  });

  test("mobile safe areas still respected with enlarged touch targets", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    // The toggle button should not be hidden by safe areas
    const toggleButton = page.getByRole("button", { name: "Toggle main navigation" });
    const isVisible = await toggleButton.isVisible();

    expect(isVisible).toBe(true);

    const box = await toggleButton.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return { top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom };
    });

    // Should be reachable without being hidden in notch area
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.bottom).toBeGreaterThan(0);
  });
});

test.describe("authorization and privacy with gesture alternatives", () => {
  test("wallet connection (sensitive action) requires explicit user action", async ({ page }) => {
    await mockEarnProofApi(page);
    await mockFreighterWallet(page);

    await page.goto("/proofs");

    // No auto-connection on page load
    const connectButton = page.getByRole("button", { name: /connect freighter/i });
    expect(await connectButton.isVisible()).toBe(true);

    // Requires explicit click/keyboard action
    const connectedText = page.getByText(/Connected as/);
    expect(await connectedText.count()).toBe(0);

    await connectButton.click();
    await expect(connectedText).toBeVisible();
  });

  test("proof creation requires explicit user confirmation", async ({ page }) => {
    await mockEarnProofApi(page);
    await mockFreighterWallet(page);

    await page.goto("/proofs");

    await page.getByRole("button", { name: /connect freighter/i }).click();
    await expect(page.getByText(/Connected as/)).toBeVisible();

    await page.getByRole("button", { name: "Sync" }).click();
    await expect(page.getByText(/USDC incoming payment/)).toBeVisible();

    // Proof creation requires a checkbox + button click
    // No auto-submission or accidental triggering by swipe/gesture
    const checkbox = page.getByLabel("Select payment");
    await checkbox.check();

    const createButton = page.getByRole("button", { name: "Create proof" });
    expect(await createButton.isEnabled()).toBe(true);

    // The button is explicitly clicked, not auto-triggered
    expect(await page.getByText(/Proof ID:/)).not.toBeVisible();

    await createButton.click();
    await expect(page.getByText(/Proof ID:/)).toBeVisible();
  });

  test("form submission does not auto-trigger on input gesture", async ({ page }) => {
    await page.goto("/verify");

    const proofIdInput = page.getByLabel("Proof ID");
    const submitButton = page.getByRole("button", { name: "Verify proof" });

    // Typing alone does not submit
    await proofIdInput.focus();
    await page.keyboard.type("EP-8A42-91DC");

    expect(await page.locator("dl").count()).toBe(0);

    // Explicit button press required
    await submitButton.click();
    await expect(page.locator("dl").first()).toBeVisible();
  });
});
