import { act, render, screen } from "@testing-library/react";
import SecurityPage from "@/app/settings/security/page";
import { clearStoredSession } from "@/lib/session";

describe("/settings/security", () => {
  it("keeps session controls and renders the incident response workspace", async () => {
    clearStoredSession();
    await act(async () => {
      render(<SecurityPage />);
      await Promise.resolve();
    });

    expect(screen.getByRole("heading", { name: "Security Settings" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Sessions" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Revoke all sessions" })).toBeInTheDocument();
    expect(screen.getByText("Sign in to view security incident response")).toBeInTheDocument();
  });
});
