/**
 * @jest-environment jsdom
 */

import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IncidentResponseWorkspace } from "../incident-response-workspace";
import {
  IncidentRequestError,
  fetchSecurityIncidents,
  parseSecurityIncidentReport,
  submitIncidentTransition,
  type FetchedIncidentTransition,
  type FetchedSecurityIncidentReport,
  type SecurityIncident,
} from "@/lib/api/security-incidents";
import { clearStoredSession, readStoredSession, storeSession } from "@/lib/session";
import {
  INCIDENT_ADMIN,
  INCIDENT_ISSUER,
  INCIDENT_TOKEN,
  INCIDENT_WORKER,
  wireContainedIncident,
  wireEvidence,
  wireIncident,
  wireReport,
} from "@/tests/fixtures/incident-fixtures";

jest.mock("@/lib/api/security-incidents", () => ({
  ...jest.requireActual("@/lib/api/security-incidents"),
  fetchSecurityIncidents: jest.fn(),
  submitIncidentTransition: jest.fn(),
}));

const mockFetch = fetchSecurityIncidents as jest.MockedFunction<typeof fetchSecurityIncidents>;
const mockSubmit = submitIncidentTransition as jest.MockedFunction<typeof submitIncidentTransition>;

const REQUEST_ID = "0123456789abcdef0123456789abcdef";
const freshIso = () => new Date().toISOString();

function freshIncident(overrides: Record<string, unknown> = {}) {
  return wireIncident({ updatedAt: freshIso(), ...overrides });
}

function freshReport(
  incidents: unknown[] = [freshIncident()],
  role: "ADMIN" | "ISSUER" | "WORKER" = "ADMIN",
  overrides: Record<string, unknown> = {},
): FetchedSecurityIncidentReport {
  return parseSecurityIncidentReport(
    wireReport(incidents, { requestId: REQUEST_ID, ...overrides }),
    REQUEST_ID,
    role,
  );
}

function freshTransition(
  incident: Record<string, unknown> = wireContainedIncident({ updatedAt: freshIso() }),
  transitionId = "tr_001",
): FetchedIncidentTransition {
  const parsed = parseSecurityIncidentReport(wireReport([incident]), REQUEST_ID, "ADMIN");
  return {
    incident: parsed.incidents[0] as SecurityIncident,
    transitionId,
    requestId: REQUEST_ID,
  };
}

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: Deferred<T>["resolve"];
  let reject!: Deferred<T>["reject"];
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  mockFetch.mockReset();
  mockSubmit.mockReset();
  storeSession({ token: INCIDENT_TOKEN, user: INCIDENT_ADMIN });
});

describe("IncidentResponseWorkspace: authorization", () => {
  it("shows the sign-in state and fetches nothing without a session", async () => {
    clearStoredSession();
    await act(async () => {
      render(<IncidentResponseWorkspace />);
      await Promise.resolve();
    });

    expect(screen.getByRole("status")).toHaveTextContent("Sign in to view security incident response");
    expect(screen.queryByText("Sessions")).not.toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it.each(["WORKER", "DEVELOPER"])("denies %s without calling the API", async (role) => {
    storeSession({ token: INCIDENT_TOKEN, user: { ...INCIDENT_WORKER, role: role as "WORKER" } });
    await act(async () => {
      render(<IncidentResponseWorkspace />);
      await Promise.resolve();
    });

    expect(screen.getByText("Access Denied")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("loads for ADMIN and ISSUER sessions", async () => {
    storeSession({ token: INCIDENT_TOKEN, user: INCIDENT_ISSUER });
    mockFetch.mockResolvedValue(freshReport([freshIncident()], "ISSUER"));
    render(<IncidentResponseWorkspace />);

    expect(await screen.findByTestId("incident-inc_2026_001")).toBeInTheDocument();
    expect(mockFetch.mock.calls[0]![0]).toMatchObject({
      token: INCIDENT_TOKEN,
      role: "ISSUER",
    });
    expect(mockFetch.mock.calls[0]![0].signal).toBeInstanceOf(AbortSignal);
  });

  it("clears the session and shows sign-in on 401", async () => {
    mockFetch.mockRejectedValue(
      new IncidentRequestError("unauthorized", REQUEST_ID, "Your session has ended."),
    );
    render(<IncidentResponseWorkspace />);

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Sign in to view security incident response"),
    );
    expect(readStoredSession()).toBeNull();
  });

  it("clears data and aborts the request when the session changes in another tab", async () => {
    mockFetch.mockResolvedValue(freshReport());
    render(<IncidentResponseWorkspace />);
    await screen.findByTestId("incident-inc_2026_001");
    const signal = mockFetch.mock.calls[0]![0].signal;

    await act(async () => {
      clearStoredSession("synced_from_other_tab");
      await Promise.resolve();
    });

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Sign in to view security incident response"),
    );
    expect(signal.aborted).toBe(true);
    expect(screen.queryByTestId("incident-inc_2026_001")).not.toBeInTheDocument();
  });
});

describe("IncidentResponseWorkspace: operations view", () => {
  it("shows severity, ownership, timeline, containment, evidence, communication and closure review together", async () => {
    mockFetch.mockResolvedValue(freshReport());
    render(<IncidentResponseWorkspace />);

    const card = await screen.findByTestId("incident-inc_2026_001");
    expect(within(card).getByRole("heading", { name: "Synthetic API key exposure" })).toBeInTheDocument();
    expect(within(card).getByText("SEV1")).toBeInTheDocument();
    expect(within(card).getByText("Investigating")).toBeInTheDocument();
    expect(within(card).getByText("Version 4")).toBeInTheDocument();
    expect(within(card).getByText("Owner: Incident commander")).toBeInTheDocument();
    expect(within(card).getByText("Team: Security operations")).toBeInTheDocument();

    const timeline = within(card).getByTestId("incident-timeline-inc_2026_001");
    expect(within(timeline).getByText(/Alert opened from synthetic telemetry/)).toBeInTheDocument();
    expect(within(timeline).getByText(/Triage started and severity set to SEV1/)).toBeInTheDocument();

    const containment = within(card).getByTestId("incident-containment-inc_2026_001");
    expect(within(containment).getByText(/Rotate exposed synthetic API key · Applied/)).toBeInTheDocument();
    expect(within(containment).getByText(/Block suspicious session range · Pending/)).toBeInTheDocument();

    const evidence = within(card).getByTestId("incident-evidence-inc_2026_001");
    expect(within(evidence).getByText(/Gateway audit excerpt · Reference: audit-ref-001/)).toBeInTheDocument();
    expect(within(evidence).getByText(/Restricted responder notes · Reference: restricted-ref-003/)).toBeInTheDocument();

    const communication = within(card).getByTestId("incident-communication-inc_2026_001");
    expect(communication).toHaveTextContent("Status: Drafted");
    expect(communication).toHaveTextContent("Reference: comm-ref-004");

    const closure = within(card).getByTestId("incident-closure-inc_2026_001");
    expect(closure).toHaveTextContent("Review: In review");
    expect(closure).toHaveTextContent("Reviewer: Security reviewer");

    expect(screen.getByTestId("incident-summary")).toHaveTextContent(
      "1 incidents shown: 1 active, 0 closed. SEV1 1, SEV2 0, SEV3 0, SEV4 0.",
    );
  });

  it("renders restricted evidence redacted for issuers", async () => {
    storeSession({ token: INCIDENT_TOKEN, user: INCIDENT_ISSUER });
    mockFetch.mockResolvedValue(freshReport([freshIncident()], "ISSUER"));
    const { container } = render(<IncidentResponseWorkspace />);

    const evidence = await screen.findByTestId("incident-evidence-inc_2026_001");
    expect(evidence).toHaveTextContent("Restricted evidence · Reference redacted");
    expect(evidence).not.toHaveTextContent("Restricted responder notes");
    expect(container.textContent).not.toContain("restricted-ref-003");
    expect(evidence).toHaveTextContent("Gateway audit excerpt · Reference: audit-ref-001");
  });

  it("renders only server-authorized transitions and disables them with deterministic reasons", async () => {
    mockFetch.mockResolvedValue(freshReport());
    render(<IncidentResponseWorkspace />);

    const card = await screen.findByTestId("incident-inc_2026_001");
    expect(within(card).getByRole("button", { name: "Contain" })).toBeEnabled();
    expect(within(card).queryByRole("button", { name: "Acknowledge" })).not.toBeInTheDocument();
    expect(within(card).queryByRole("button", { name: "Resolve" })).not.toBeInTheDocument();
    expect(within(card).queryByRole("button", { name: "Close incident" })).not.toBeInTheDocument();
  });

  it("requires an approved closure review before enabling close", async () => {
    mockFetch.mockResolvedValue(
      freshReport([
        freshIncident({
          status: "resolved",
          authorizedActions: ["close"],
          closureReview: { state: "in-review", reviewerLabel: "Reviewer", reviewedAt: null },
        }),
      ]),
    );
    render(<IncidentResponseWorkspace />);

    const card = await screen.findByTestId("incident-inc_2026_001");
    const close = within(card).getByRole("button", { name: "Close incident" });
    expect(close).toBeDisabled();
    expect(within(card).getByText("Closure requires an approved review.")).toBeInTheDocument();
    expect(within(card).getByText("Closure review must be approved before closing.")).toBeInTheDocument();
  });

  it("disables stale actions, explains why, and refreshes on demand", async () => {
    const staleIncident = freshIncident({
      updatedAt: new Date(Date.now() - 6 * 60 * 1000).toISOString(),
    });
    mockFetch.mockResolvedValueOnce(freshReport([staleIncident])).mockResolvedValueOnce(freshReport());
    const user = userEvent.setup();
    render(<IncidentResponseWorkspace />);

    const card = await screen.findByTestId("incident-inc_2026_001");
    expect(within(card).getByTestId("incident-stale-inc_2026_001")).toBeInTheDocument();
    const contain = within(card).getByRole("button", { name: "Contain" });
    expect(contain).toBeDisabled();
    expect(contain).toHaveAccessibleDescription("This incident view is stale. Refresh before acting.");

    await user.click(screen.getByRole("button", { name: "Refresh incidents" }));
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("button", { name: "Contain" })).toBeEnabled();
  });

  it("notes closed incidents, invalid incidents and withheld evidence", async () => {
    const report = freshReport([
      freshIncident({ id: "inc_closed", status: "closed", authorizedActions: [] }),
      freshIncident({
        id: "inc_leak",
        evidence: [wireEvidence({ content: "synthetic raw log line" })],
      }),
      wireIncident({ id: "inc_bad", severity: "SEV9" }),
    ]);
    mockFetch.mockResolvedValue(report);
    render(<IncidentResponseWorkspace />);

    expect(await screen.findByTestId("incident-inc_closed")).toHaveTextContent(
      "Incident closed. No further transitions are available.",
    );
    expect(screen.getByTestId("incident-withheld-evidence-inc_leak")).toHaveTextContent(
      "1 evidence item withheld because they fell outside the response contract.",
    );
    expect(screen.getByTestId("incident-invalid-note")).toHaveTextContent(
      "1 incident could not be displayed.",
    );
    expect(document.body.textContent).not.toContain("raw log line");
  });

  it("shows an empty state when there are no incidents", async () => {
    mockFetch.mockResolvedValue(freshReport([]));
    render(<IncidentResponseWorkspace />);

    expect(await screen.findByText("No security incidents to review.")).toBeInTheDocument();
  });
});

describe("IncidentResponseWorkspace: transitions", () => {
  it("submits an authorized action with the version, updates the snapshot, and ignores replayed transition ids", async () => {
    mockFetch.mockResolvedValue(freshReport());
    mockSubmit
      .mockResolvedValueOnce(freshTransition())
      .mockResolvedValueOnce(
        freshTransition(
          wireIncident({
            status: "monitoring",
            version: 6,
            updatedAt: freshIso(),
            authorizedActions: ["resolve"],
          }),
          "tr_001",
        ),
      );
    const user = userEvent.setup();
    render(<IncidentResponseWorkspace />);

    await user.click(await screen.findByRole("button", { name: "Contain" }));

    await waitFor(() => expect(mockSubmit).toHaveBeenCalledTimes(1));
    expect(mockSubmit.mock.calls[0]![0]).toMatchObject({
      token: INCIDENT_TOKEN,
      role: "ADMIN",
      action: "contain",
      incident: expect.objectContaining({ id: "inc_2026_001", version: 4 }),
    });
    expect(mockSubmit.mock.calls[0]![0].signal).toBeInstanceOf(AbortSignal);

    const card = await screen.findByTestId("incident-inc_2026_001");
    expect(within(card).getByText("Contained")).toBeInTheDocument();
    expect(within(card).getByText("Version 5")).toBeInTheDocument();
    const monitor = within(card).getByRole("button", { name: "Start monitoring" });
    expect(monitor).toBeEnabled();
    expect(within(card).queryByRole("button", { name: "Contain" })).not.toBeInTheDocument();

    await user.click(monitor);
    await waitFor(() => expect(mockSubmit).toHaveBeenCalledTimes(2));
    // Same transition id means the response is a replay and must not advance the UI.
    expect(within(card).getByText("Version 5")).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Start monitoring" })).toBeEnabled();
  });

  it("disables the action while a transition is in flight", async () => {
    const pending = deferred<FetchedIncidentTransition>();
    mockFetch.mockResolvedValue(freshReport());
    mockSubmit.mockReturnValue(pending.promise);
    const user = userEvent.setup();
    render(<IncidentResponseWorkspace />);

    await user.click(await screen.findByRole("button", { name: "Contain" }));
    expect(screen.getByRole("button", { name: "Submitting..." })).toBeDisabled();

    await act(async () => {
      pending.resolve(freshTransition());
      await pending.promise;
    });

    expect(await screen.findByRole("button", { name: "Start monitoring" })).toBeInTheDocument();
  });

  it("shows a deterministic denial when the server lists an action the caller's role cannot perform", async () => {
    storeSession({ token: INCIDENT_TOKEN, user: INCIDENT_ISSUER });
    mockFetch.mockResolvedValue(
      freshReport(
        [
          freshIncident({
            status: "resolved",
            authorizedActions: ["resolve", "close"],
            closureReview: { state: "approved", reviewerLabel: "Reviewer", reviewedAt: freshIso() },
          }),
        ],
        "ISSUER",
      ),
    );
    render(<IncidentResponseWorkspace />);

    const card = await screen.findByTestId("incident-inc_2026_001");
    const resolve = within(card).getByRole("button", { name: "Resolve" });
    expect(resolve).toBeDisabled();
    expect(resolve).toHaveAccessibleDescription("Your role cannot perform this action.");
  });

  it("shows a conflict alert with reference and keeps the current snapshot until refresh", async () => {
    mockFetch.mockResolvedValueOnce(freshReport()).mockResolvedValueOnce(freshReport());
    mockSubmit.mockRejectedValue(
      new IncidentRequestError(
        "conflict",
        REQUEST_ID,
        "This incident changed since it was loaded. Refresh first.",
      ),
    );
    const user = userEvent.setup();
    render(<IncidentResponseWorkspace />);

    await user.click(await screen.findByRole("button", { name: "Contain" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      `This incident changed since it was loaded. Refresh first. Reference: ${REQUEST_ID}`,
    );
    expect(screen.getByText("Version 4")).toBeInTheDocument();

    await user.click(within(alert.parentElement as HTMLElement).getByRole("button", { name: "Refresh incidents" }));
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));
  });

  it("clears the session on an unauthorized action response", async () => {
    mockFetch.mockResolvedValue(freshReport());
    mockSubmit.mockRejectedValue(
      new IncidentRequestError("unauthorized", REQUEST_ID, "Your session has ended."),
    );
    const user = userEvent.setup();
    render(<IncidentResponseWorkspace />);

    await user.click(await screen.findByRole("button", { name: "Contain" }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Sign in to view security incident response"),
    );
    expect(readStoredSession()).toBeNull();
  });
});

describe("IncidentResponseWorkspace: errors and pagination", () => {
  it("shows an error with reference and retries", async () => {
    mockFetch
      .mockRejectedValueOnce(
        new IncidentRequestError("failed", REQUEST_ID, "Unable to load security incident response."),
      )
      .mockResolvedValueOnce(freshReport());
    const user = userEvent.setup();
    render(<IncidentResponseWorkspace />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(`Unable to load security incident response. Reference: ${REQUEST_ID}`);

    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("incident-inc_2026_001")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows terminal denied and unavailable states without retry", async () => {
    mockFetch.mockRejectedValueOnce(
      new IncidentRequestError("forbidden", REQUEST_ID, "You do not have access to security incident response."),
    );
    const { unmount } = render(<IncidentResponseWorkspace />);

    expect(await screen.findByText("Incident response access denied")).toBeInTheDocument();
    expect(screen.getByText(`Reference: ${REQUEST_ID}`)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    unmount();

    mockFetch.mockRejectedValueOnce(
      new IncidentRequestError("unavailable", REQUEST_ID, "Security incident response is not available."),
    );
    render(<IncidentResponseWorkspace />);
    expect(await screen.findByText("Incident response unavailable")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it("loads the next page with the opaque cursor, drops duplicate ids, and ends pagination", async () => {
    mockFetch
      .mockResolvedValueOnce(freshReport([freshIncident()], "ADMIN", { nextCursor: "c_1" }))
      .mockResolvedValueOnce(
        freshReport(
          [
            freshIncident(),
            freshIncident({ id: "inc_2026_002", title: "Synthetic second incident", severity: "SEV3", authorizedActions: [] }),
          ],
          "ADMIN",
        ),
      );
    const user = userEvent.setup();
    render(<IncidentResponseWorkspace />);

    await screen.findByTestId("incident-inc_2026_001");
    const loadMore = screen.getByRole("button", { name: "Load more" });
    await user.click(loadMore);

    expect(await screen.findByTestId("incident-inc_2026_002")).toBeInTheDocument();
    expect(screen.getByTestId("incident-summary")).toHaveTextContent("2 incidents shown");
    expect(screen.getAllByTestId("incident-inc_2026_001")).toHaveLength(1);
    expect(mockFetch.mock.calls[1]![0]).toMatchObject({ cursor: "c_1" });
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("uses a generic message for an unexpected error", async () => {
    mockFetch.mockRejectedValue(new Error("boom"));
    render(<IncidentResponseWorkspace />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Unable to load security incident response. Please try again.");
    expect(alert).not.toHaveTextContent("boom");
  });
});
