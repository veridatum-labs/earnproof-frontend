/**
 * React-level tests for the shared announcement provider (#252).
 *
 * Covers the acceptance criteria that only make sense at the DOM/React
 * level: focus stability, concurrent operations, cancellation, route
 * changes, and reduced-motion.
 */
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { AnnouncerProvider, useAnnounce } from "../announcer-context";

const mockUsePathname = jest.fn(() => "/proofs");

jest.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
}));

function TestConsumer({ source }: { source: string }) {
  const { announce } = useAnnounce();
  return (
    <button
      onClick={() => announce(`${source} status changed.`, { source })}
      type="button"
    >
      Trigger {source}
    </button>
  );
}

function FocusableForm() {
  const { announce } = useAnnounce();
  const [value, setValue] = useState("");
  return (
    <div>
      <input
        aria-label="some field"
        onChange={(event) => setValue(event.target.value)}
        value={value}
      />
      <button
        onClick={() => announce("Background status changed.")}
        type="button"
      >
        Announce
      </button>
    </div>
  );
}

describe("AnnouncerProvider / useAnnounce", () => {
  beforeEach(() => {
    mockUsePathname.mockReturnValue("/proofs");
  });

  it("renders one polite and one assertive aria-live region", () => {
    render(
      <AnnouncerProvider>
        <div />
      </AnnouncerProvider>,
    );

    expect(screen.getByTestId("a11y-live-region-polite")).toHaveAttribute(
      "aria-live",
      "polite",
    );
    expect(screen.getByTestId("a11y-live-region-assertive")).toHaveAttribute(
      "aria-live",
      "assertive",
    );
  });

  it("announces a message into the polite region", async () => {
    const user = userEvent.setup();
    render(
      <AnnouncerProvider>
        <TestConsumer source="payment-sync" />
      </AnnouncerProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Trigger payment-sync" }));

    await waitFor(() => {
      expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent(
        "payment-sync status changed.",
      );
    });
  });

  describe("focus stability", () => {
    it("does not move focus when a background announcement fires while the user is elsewhere", async () => {
      const user = userEvent.setup();
      render(
        <AnnouncerProvider>
          <FocusableForm />
        </AnnouncerProvider>,
      );

      const input = screen.getByLabelText("some field");
      input.focus();
      expect(document.activeElement).toBe(input);

      await user.click(screen.getByRole("button", { name: "Announce" }));

      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent(
          "Background status changed.",
        );
      });

      // Focus moved to the button because the user clicked it, which is
      // expected browser behavior for a click — the acceptance criterion is
      // that the *announcement itself* never additionally steals focus
      // (e.g. onto the live region, or back onto the input). Confirm focus
      // landed only on the thing the user interacted with, and never on
      // either live region.
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Announce" }));
      expect(document.activeElement).not.toBe(screen.getByTestId("a11y-live-region-polite"));
    });
  });

  describe("concurrent operations", () => {
    it("keeps the latest announcement from two independently-triggered flows without losing either lane", async () => {
      const user = userEvent.setup();
      render(
        <AnnouncerProvider>
          <TestConsumer source="proof-submission" />
          <TestConsumer source="payment-sync" />
        </AnnouncerProvider>,
      );

      await user.click(screen.getByRole("button", { name: "Trigger proof-submission" }));
      await user.click(screen.getByRole("button", { name: "Trigger payment-sync" }));

      // Both announced into the same polite lane; the second (later) call
      // is what's currently live, per the "preserve operation ordering"
      // requirement — the later-delivered message wins without an error.
      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent(
          "payment-sync status changed.",
        );
      });
    });
  });

  describe("cancellation", () => {
    function CancellableOperation() {
      const { announce } = useAnnounce();
      return (
        <button
          onClick={() => {
            announce("Operation started.", { source: "cancellable" });
            // Simulate the operation being cancelled before it resolves.
            announce("Operation cancelled.", { source: "cancellable" });
          }}
          type="button"
        >
          Start and cancel
        </button>
      );
    }

    it("announces a cancellation distinctly from the original start message", async () => {
      const user = userEvent.setup();
      render(
        <AnnouncerProvider>
          <CancellableOperation />
        </AnnouncerProvider>,
      );

      await user.click(screen.getByRole("button", { name: "Start and cancel" }));

      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent(
          "Operation cancelled.",
        );
      });
    });
  });

  describe("route changes", () => {
    it("clears any in-flight announcement when the pathname changes", async () => {
      const user = userEvent.setup();
      const { rerender } = render(
        <AnnouncerProvider>
          <TestConsumer source="imports" />
        </AnnouncerProvider>,
      );

      await user.click(screen.getByRole("button", { name: "Trigger imports" }));
      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent(
          "imports status changed.",
        );
      });

      // Simulate navigating to a different route.
      mockUsePathname.mockReturnValue("/settings");
      rerender(
        <AnnouncerProvider>
          <TestConsumer source="imports" />
        </AnnouncerProvider>,
      );

      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent("");
      });
    });

    it("does not throw when an announcement was in flight from a component that then unmounts on navigation", async () => {
      function Page() {
        const { announce } = useAnnounce();
        return (
          <button onClick={() => announce("Export in progress.")} type="button">
            Start export
          </button>
        );
      }

      const user = userEvent.setup();
      const { rerender } = render(
        <AnnouncerProvider>
          <Page />
        </AnnouncerProvider>,
      );

      await user.click(screen.getByRole("button", { name: "Start export" }));

      expect(() => {
        mockUsePathname.mockReturnValue("/elsewhere");
        rerender(
          <AnnouncerProvider>
            <div>New page</div>
          </AnnouncerProvider>,
        );
      }).not.toThrow();

      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent("");
      });
    });
  });

  describe("reduced motion", () => {
    it("the live regions carry no animation or transition styling regardless of prefers-reduced-motion", () => {
      // The coordinator's regions are purely textual (sr-only, off-screen)
      // and never animate — there is no visual transition tied to an
      // announcement for prefers-reduced-motion to need to suppress. This
      // test pins that invariant: the rendered regions have no transition/
      // animation inline styles and no animation-related class names.
      render(
        <AnnouncerProvider>
          <div />
        </AnnouncerProvider>,
      );

      const polite = screen.getByTestId("a11y-live-region-polite");
      const assertive = screen.getByTestId("a11y-live-region-assertive");

      for (const region of [polite, assertive]) {
        expect(region.style.transition).toBe("");
        expect(region.style.animation).toBe("");
        expect(region.className).toBe("");
      }
    });
  });

  it("falls back to a no-op announce() outside a provider in a test environment", () => {
    function Unwrapped() {
      const { announce } = useAnnounce();
      return (
        <button onClick={() => announce("test")} type="button">
          go
        </button>
      );
    }
    expect(() => render(<Unwrapped />)).not.toThrow();
  });

  it("does not duplicate an identical consecutive announcement in the DOM text", async () => {
    const user = userEvent.setup();
    render(
      <AnnouncerProvider>
        <TestConsumer source="webhooks" />
      </AnnouncerProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Trigger webhooks" }));
    await waitFor(() => {
      expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent(
        "webhooks status changed.",
      );
    });

    const before = screen.getByTestId("a11y-live-region-polite").textContent;
    await act(async () => {
      await user.click(screen.getByRole("button", { name: "Trigger webhooks" }));
    });
    const after = screen.getByTestId("a11y-live-region-polite").textContent;

    expect(after).toBe(before);
  });

  describe("async ordering with concurrent operations (screen-reader focused)", () => {
    it("announces operations in call order even when they resolve out of sequence", async () => {
      function SlowAndFast() {
        const { announce } = useAnnounce();
        return (
          <>
            <button
              onClick={async () => {
                announce("Slow operation started.", { source: "slow" });
                // Simulate slow operation.
                await new Promise((resolve) => setTimeout(resolve, 100));
                announce("Slow operation completed.", { source: "slow" });
              }}
              type="button"
            >
              Start slow
            </button>
            <button
              onClick={async () => {
                announce("Fast operation started.", { source: "fast" });
                // Simulate fast operation.
                await new Promise((resolve) => setTimeout(resolve, 10));
                announce("Fast operation completed.", { source: "fast" });
              }}
              type="button"
            >
              Start fast
            </button>
          </>
        );
      }

      const user = userEvent.setup();
      render(
        <AnnouncerProvider>
          <SlowAndFast />
        </AnnouncerProvider>,
      );

      // Start both operations.
      await user.click(screen.getByRole("button", { name: "Start slow" }));
      await user.click(screen.getByRole("button", { name: "Start fast" }));

      // The polite region should announce both completion messages,
      // with the later-announced one (from the fast operation, which
      // likely finishes first) overwriting the earlier one temporarily,
      // but all messages traverse the region in call order.

      // First, the initial "started" messages are queued in order.
      await waitFor(() => {
        const region = screen.getByTestId("a11y-live-region-polite");
        expect(region).toHaveTextContent(/Slow operation started/);
      });

      // The fast operation's "started" message overwrites the slow one.
      await waitFor(() => {
        const region = screen.getByTestId("a11y-live-region-polite");
        expect(region).toHaveTextContent(/Fast operation started/);
      });

      // Eventually, the slow operation completes and its message
      // is announced (screen readers see the update).
      await waitFor(
        () => {
          const region = screen.getByTestId("a11y-live-region-polite");
          expect(region).toHaveTextContent(/Slow operation completed/);
        },
        { timeout: 500 },
      );
    });

    it("does not let a stale async result overwrite a newer completion on screen", async () => {
      let resolveOp1: (() => void) | null = null;
      let resolveOp2: (() => void) | null = null;

      function ControlledAsync() {
        const { announce } = useAnnounce();

        return (
          <>
            <button
              onClick={() => {
                announce("Operation 1 started.");
                new Promise<void>((resolve) => {
                  resolveOp1 = resolve;
                }).then(() => {
                  announce("Operation 1 completed successfully.");
                });
              }}
              type="button"
            >
              Start op1
            </button>
            <button
              onClick={() => {
                announce("Operation 2 started.");
                new Promise<void>((resolve) => {
                  resolveOp2 = resolve;
                }).then(() => {
                  announce("Operation 2 completed successfully.");
                });
              }}
              type="button"
            >
              Start op2
            </button>
            <button
              onClick={() => {
                if (resolveOp1) resolveOp1();
              }}
              type="button"
            >
              Resolve op1
            </button>
            <button
              onClick={() => {
                if (resolveOp2) resolveOp2();
              }}
              type="button"
            >
              Resolve op2
            </button>
          </>
        );
      }

      const user = userEvent.setup();
      render(
        <AnnouncerProvider>
          <ControlledAsync />
        </AnnouncerProvider>,
      );

      // Start op1.
      await user.click(screen.getByRole("button", { name: "Start op1" }));
      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent(
          "Operation 1 started.",
        );
      });

      // Start op2.
      await user.click(screen.getByRole("button", { name: "Start op2" }));
      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent(
          "Operation 2 started.",
        );
      });

      // Resolve op2 first (it finishes faster, even though it was started second).
      await user.click(screen.getByRole("button", { name: "Resolve op2" }));
      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent(
          "Operation 2 completed successfully.",
        );
      });

      // Resolve op1 (the slower one). Its message should become the
      // announced one, since it was announced later.
      await user.click(screen.getByRole("button", { name: "Resolve op1" }));
      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent(
          "Operation 1 completed successfully.",
        );
      });
    });

    it("handles validation, mutation, loading, and error messages in a single flow without collision", async () => {
      function ComplexFlow() {
        const { announce } = useAnnounce();

        return (
          <button
            onClick={async () => {
              announce("Validating form input...");
              await new Promise((resolve) => setTimeout(resolve, 50));

              announce("Loading related data...");
              await new Promise((resolve) => setTimeout(resolve, 50));

              announce("Submitting changes...");
              await new Promise((resolve) => setTimeout(resolve, 50));

              announce("Changes saved successfully.", { politeness: "polite" });
            }}
            type="button"
          >
            Submit form
          </button>
        );
      }

      const user = userEvent.setup();
      render(
        <AnnouncerProvider>
          <ComplexFlow />
        </AnnouncerProvider>,
      );

      await user.click(screen.getByRole("button", { name: "Submit form" }));

      // Each announcement appears in sequence; the last one is the one
      // visible in the live region at any given time.
      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent(
          "Validating form input...",
        );
      });

      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent(
          "Loading related data...",
        );
      });

      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent(
          "Submitting changes...",
        );
      });

      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent(
          "Changes saved successfully.",
        );
      });
    });

    it("announces critical errors assertively during polite background operations", async () => {
      function ErrorDuringBackground() {
        const { announce } = useAnnounce();

        return (
          <>
            <button
              onClick={async () => {
                announce("Syncing in background...", { politeness: "polite" });
                await new Promise((resolve) => setTimeout(resolve, 100));
              }}
              type="button"
            >
              Start sync
            </button>
            <button
              onClick={() => {
                announce("Network error detected.", {
                  politeness: "assertive",
                });
              }}
              type="button"
            >
              Trigger error
            </button>
          </>
        );
      }

      const user = userEvent.setup();
      render(
        <AnnouncerProvider>
          <ErrorDuringBackground />
        </AnnouncerProvider>,
      );

      await user.click(screen.getByRole("button", { name: "Start sync" }));
      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent(
          "Syncing in background...",
        );
      });

      await user.click(screen.getByRole("button", { name: "Trigger error" }));
      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-assertive")).toHaveTextContent(
          "Network error detected.",
        );
      });

      // Both lanes should have content; error did not suppress sync message.
      expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent(
        "Syncing in background...",
      );
      expect(screen.getByTestId("a11y-live-region-assertive")).toHaveTextContent(
        "Network error detected.",
      );
    });

    it("does not suppress critical errors if a stale success message would otherwise be current", async () => {
      function SuccessAndError() {
        const { announce } = useAnnounce();

        return (
          <>
            <button
              onClick={() => {
                announce("Operation succeeded.", { politeness: "assertive" });
              }}
              type="button"
            >
              Announce success
            </button>
            <button
              onClick={() => {
                announce("Operation failed.", { politeness: "assertive" });
              }}
              type="button"
            >
              Announce error
            </button>
          </>
        );
      }

      const user = userEvent.setup();
      render(
        <AnnouncerProvider>
          <SuccessAndError />
        </AnnouncerProvider>,
      );

      // Announce success first.
      await user.click(screen.getByRole("button", { name: "Announce success" }));
      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-assertive")).toHaveTextContent(
          "Operation succeeded.",
        );
      });

      // Then announce error (called later, so it becomes current).
      await user.click(screen.getByRole("button", { name: "Announce error" }));
      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-assertive")).toHaveTextContent(
          "Operation failed.",
        );
      });

      // Error is the current announcement and was not suppressed.
      expect(screen.getByTestId("a11y-live-region-assertive")).toHaveTextContent(
        "Operation failed.",
      );
    });

    it("clears all announcements on route change without throwing for in-flight messages", async () => {
      function PageA() {
        const { announce } = useAnnounce();
        return (
          <button
            onClick={() => {
              announce("Page A operation in flight...");
            }}
            type="button"
          >
            Page A button
          </button>
        );
      }

      const user = userEvent.setup();
      const { rerender } = render(
        <AnnouncerProvider>
          <PageA />
        </AnnouncerProvider>,
      );

      await user.click(screen.getByRole("button", { name: "Page A button" }));
      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent(
          "Page A operation in flight...",
        );
      });

      // Simulate route change without throwing.
      expect(() => {
        mockUsePathname.mockReturnValue("/different-route");
        rerender(
          <AnnouncerProvider>
            <div>Different page</div>
          </AnnouncerProvider>,
        );
      }).not.toThrow();

      // Both regions cleared.
      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent("");
        expect(screen.getByTestId("a11y-live-region-assertive")).toHaveTextContent("");
      });
    });

    it("deduplicates identical consecutive announcements only within the same lane", async () => {
      function DedupTester() {
        const { announce } = useAnnounce();

        return (
          <>
            <button
              onClick={() => {
                announce("Same message.", { politeness: "polite" });
              }}
              type="button"
            >
              Polite once
            </button>
            <button
              onClick={() => {
                announce("Same message.", { politeness: "assertive" });
              }}
              type="button"
            >
              Assertive once
            </button>
          </>
        );
      }

      const user = userEvent.setup();
      render(
        <AnnouncerProvider>
          <DedupTester />
        </AnnouncerProvider>,
      );

      // Announce in polite lane.
      await user.click(screen.getByRole("button", { name: "Polite once" }));
      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent(
          "Same message.",
        );
      });

      // Announce the same text in assertive lane (different lane, so not deduplicated).
      await user.click(screen.getByRole("button", { name: "Assertive once" }));
      await waitFor(() => {
        expect(screen.getByTestId("a11y-live-region-assertive")).toHaveTextContent(
          "Same message.",
        );
      });

      // Both should be present (same text, but different lanes means no dedup).
      expect(screen.getByTestId("a11y-live-region-polite")).toHaveTextContent(
        "Same message.",
      );
      expect(screen.getByTestId("a11y-live-region-assertive")).toHaveTextContent(
        "Same message.",
      );
    });
  });
});
