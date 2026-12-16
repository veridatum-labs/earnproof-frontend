/**
 * Tests for Support Access settings page.
 */

import { render, screen } from "@testing-library/react";
import SupportAccessPage from "./page";

// Mock the component
jest.mock("@/components/support/consent-container", () => ({
  SupportAccessConsentContainer: ({ userId }: { userId: string }) => (
    <div data-testid="consent-container">Container for {userId}</div>
  ),
}));

// Mock session storage
jest.mock("@/lib/session", () => ({
  readStoredSession: jest.fn(() => ({
    user: { id: "user_test_123" },
    token: "token_123",
  })),
  subscribeSession: jest.fn(() => () => {}),
}));

jest.mock("react", () => {
  const React = jest.requireActual("react");
  return {
    ...React,
    useSyncExternalStore: jest.fn((subscribe, getSnapshot) => getSnapshot()),
  };
});

describe("Support Access Settings Page", () => {
  it("renders page heading", () => {
    render(<SupportAccessPage />);
    expect(screen.getByRole("heading", { level: 1, name: /Support Access/ })).toBeInTheDocument();
  });

  it("renders page description", () => {
    render(<SupportAccessPage />);
    expect(screen.getByText(/Manage time-bound support access requests/)).toBeInTheDocument();
  });

  it("renders consent container with user ID", () => {
    render(<SupportAccessPage />);
    expect(screen.getByTestId("consent-container")).toBeInTheDocument();
    expect(screen.getByText(/Container for user_test_123/)).toBeInTheDocument();
  });

  it("has main landmark", () => {
    const { container } = render(<SupportAccessPage />);
    expect(container.querySelector("main")).toBeInTheDocument();
  });

  it("applies dark theme styling", () => {
    const { container } = render(<SupportAccessPage />);
    const mainElement = container.querySelector("main");
    expect(mainElement).toHaveClass("bg-gradient-to-b", "from-slate-950", "to-slate-900");
  });

  it("is responsive", () => {
    const { container } = render(<SupportAccessPage />);
    const mainElement = container.querySelector("main");
    expect(mainElement).toHaveClass("px-4", "sm:px-6");
  });
});
