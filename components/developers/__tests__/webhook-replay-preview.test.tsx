import { fireEvent, render, screen } from "@testing-library/react";
import { WebhookReplayPreview } from "../webhook-replay-preview";
import type { ReplayPreviewInput } from "@/lib/webhooks/replay-preview";

const NOW = new Date("2026-12-18T12:00:00.000Z");

function props(overrides: Partial<Omit<ReplayPreviewInput, "now">> = {}) {
  const base: Omit<ReplayPreviewInput, "now"> = {
    delivery: {
      id: "dlv_123",
      webhookId: "wh_1",
      eventType: "proof.verified",
      status: "FAILED",
      attemptCount: 1,
      createdAt: "2026-12-18T11:55:00.000Z",
      failedAt: "2026-12-18T11:56:00.000Z",
      failureCode: "timeout",
    },
    webhook: {
      id: "wh_1",
      url: "https://user:topsecret@hooks.example.test/private?token=abc",
      status: "ACTIVE",
      events: ["proof.verified"],
    },
    payload: { proofId: "p1", amount: "PRIVATE_AMOUNT_VALUE", secret: "PAYLOAD_SECRET" },
    signingSecretAvailable: true,
    actorRole: "DEVELOPER",
    ...overrides,
  };
  return base;
}

describe("WebhookReplayPreview (#424)", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("renders a preview without fetching, enqueuing or revealing secrets", () => {
    const fetchSpy = jest.spyOn(globalThis, "fetch");
    render(<WebhookReplayPreview {...props()} now={NOW} />);

    expect(screen.getByRole("heading", { name: /Replay preview for delivery dlv_123/ })).toBeInTheDocument();
    expect(screen.getByTestId("replay-route")).toHaveTextContent("https://hooks.example.test");
    expect(screen.getByText(/Attempt 2/)).toBeInTheDocument();
    expect(screen.getByText(/HMAC-SHA256/)).toBeInTheDocument();
    expect(screen.getByText("proofId")).toBeInTheDocument();
    const text = document.body.textContent ?? "";
    for (const secret of ["topsecret", "PRIVATE_AMOUNT_VALUE", "PAYLOAD_SECRET", "token=abc", "/private"]) {
      expect(text).not.toContain(secret);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("disables replay while blockers remain and lists them", () => {
    const onRequestReplay = jest.fn();
    render(
      <WebhookReplayPreview
        {...props({ webhook: { ...props().webhook, status: "DISABLED" }, signingSecretAvailable: false })}
        now={NOW}
        onRequestReplay={onRequestReplay}
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Replay blockers");
    expect(alert).toHaveTextContent("disabled");
    expect(alert).toHaveTextContent("signing secret");
    const button = screen.getByRole("button", { name: "Request replay" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-describedby");
    fireEvent.click(button);
    expect(onRequestReplay).not.toHaveBeenCalled();
  });

  it("keeps replay disabled for unauthorized roles", () => {
    const onRequestReplay = jest.fn();
    render(<WebhookReplayPreview {...props({ actorRole: "VIEWER" })} now={NOW} onRequestReplay={onRequestReplay} />);
    const button = screen.getByRole("button", { name: "Request replay" });
    expect(button).toBeDisabled();
    expect(screen.getByText(/require the DEVELOPER or ADMIN role/)).toBeInTheDocument();
  });

  it("delegates an authorized replay request through the callback only", () => {
    const onRequestReplay = jest.fn();
    const fetchSpy = jest.spyOn(globalThis, "fetch");
    render(<WebhookReplayPreview {...props()} now={NOW} onRequestReplay={onRequestReplay} />);
    const button = screen.getByRole("button", { name: "Request replay" });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(onRequestReplay).toHaveBeenCalledWith("dlv_123");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("stays inert when no replay callback is supplied", () => {
    render(<WebhookReplayPreview {...props()} now={NOW} />);
    expect(screen.getByRole("button", { name: "Request replay" })).toBeDisabled();
  });

  it("announces the classification and warnings accessibly", () => {
    render(
      <WebhookReplayPreview
        {...props({ delivery: { ...props().delivery, status: "SUCCESS", attemptCount: 5 } })}
        now={NOW}
      />,
    );
    expect(screen.getByLabelText(/Classification: Blocked/)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("already succeeded");
    expect(screen.getByRole("alert")).toHaveTextContent("5-attempt replay limit");
  });
});
