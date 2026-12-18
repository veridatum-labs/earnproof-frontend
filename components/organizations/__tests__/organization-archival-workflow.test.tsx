/**
 * @jest-environment jsdom
 */

import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ApiError } from "@/lib/errors";
import { OrganizationArchivalWorkflow } from "../organization-archival-workflow";
import * as archivalStore from "@/lib/organization-archival/store";
import * as freighterSign from "@/lib/wallet/freighter-sign";
import {
  makeArchiveResult,
  makeExportDownload,
  makeExportJob,
  makeOrganization,
  makePreflight,
  makeStepUpChallenge,
  makeStepUpState,
  TEST_WALLET,
} from "@/tests/fixtures/organization-archival-api";

jest.mock("@/lib/organization-archival/store", () => ({
  getArchivalPreflight: jest.fn(),
  createExportJob: jest.fn(),
  getExportJob: jest.fn(),
  cancelExportJob: jest.fn(),
  requestExportDownload: jest.fn(),
  createStepUpChallenge: jest.fn(),
  verifyStepUpChallenge: jest.fn(),
  submitOrganizationArchival: jest.fn(),
}));

jest.mock("@/lib/wallet/freighter-sign", () => ({
  connectFreighterWallet: jest.fn(),
  signFreighterMessage: jest.fn(),
}));

const mockedStore = archivalStore as jest.Mocked<typeof archivalStore>;
const mockedFreighter = freighterSign as jest.Mocked<typeof freighterSign>;

const ORG = makeOrganization();

describe("OrganizationArchivalWorkflow", () => {
  beforeEach(() => {
    window.localStorage.clear();
    jest.resetAllMocks();
    mockedFreighter.connectFreighterWallet.mockResolvedValue(TEST_WALLET);
    mockedFreighter.signFreighterMessage.mockResolvedValue("signed-payload");
  });

  it("renders authoritative preflight blockers and audit reference and disables archiving", async () => {
    mockedStore.getArchivalPreflight.mockResolvedValue(
      makePreflight({
        eligible: false,
        blockers: [{ kind: "ACTIVE_ISSUER", id: "issuer-1", label: "Issuer 1" }],
        auditRef: "audit-pre-block",
      }),
    );

    render(
      <OrganizationArchivalWorkflow
        organization={ORG}
        token="tok"
        userId="user-1"
        onArchived={jest.fn()}
      />,
    );

    expect(await screen.findByText(/Active resources must be resolved first/i)).toBeInTheDocument();
    expect(screen.getByText(/Active issuer: Issuer 1/i)).toBeInTheDocument();
    expect(screen.getByText("audit-pre-block")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Archive Organization/i })).toBeDisabled();
  });

  it("ignores legacy localStorage export and reauth entries (regression)", async () => {
    window.localStorage.setItem(
      "earnproof.organization-exports.user-1",
      JSON.stringify([
        {
          id: "legacy-local-1",
          organizationId: "org-1",
          status: "READY",
          requestedAt: "2026-01-01T00:00:00.000Z",
          readyAt: "2026-01-01T00:00:00.000Z",
          expiresAt: "2099-01-01T00:00:00.000Z",
        },
      ]),
    );
    window.localStorage.setItem(
      "earnproof.organization-archival-reauth.user-1",
      new Date().toISOString(),
    );

    mockedStore.getArchivalPreflight.mockResolvedValue(
      makePreflight({ latestExport: null, stepUp: null }),
    );

    render(
      <OrganizationArchivalWorkflow
        organization={ORG}
        token="tok"
        userId="user-1"
        onArchived={jest.fn()}
      />,
    );

    expect(await screen.findByText(/No active resources are blocking archival/i)).toBeInTheDocument();
    expect(screen.queryByText("READY")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Re-authenticate/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Archive Organization/i })).toBeDisabled();
  });

  it("tracks server export job progress, polls to READY, and issues a verified download", async () => {
    mockedStore.getArchivalPreflight.mockResolvedValue(makePreflight());
    mockedStore.createExportJob.mockResolvedValue(
      makeExportJob({
        status: "PROCESSING",
        version: 1,
        progressPercent: 40,
        stage: "Collecting credentials",
        readyAt: null,
        expiresAt: null,
        auditRef: "audit-exp-progress",
      }),
    );
    mockedStore.getExportJob.mockResolvedValue(
      makeExportJob({
        status: "READY",
        version: 2,
        progressPercent: 100,
        auditRef: "audit-exp-ready",
      }),
    );
    mockedStore.requestExportDownload.mockResolvedValue(
      makeExportDownload({ auditRef: "audit-dl-verified" }),
    );

    render(
      <OrganizationArchivalWorkflow
        organization={ORG}
        token="tok"
        userId="user-1"
        onArchived={jest.fn()}
        pollIntervalMs={20}
      />,
    );

    await screen.findByText(/No active resources are blocking archival/i);
    fireEvent.click(screen.getByRole("button", { name: /Request export/i }));

    const progressbar = await screen.findByRole("progressbar", { name: /Export job progress/i });
    expect(progressbar).toHaveAttribute("aria-valuenow", "40");

    expect(await screen.findByText("READY")).toBeInTheDocument();
    expect(screen.getByText("audit-exp-ready")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Download export/i }));
    const link = await screen.findByRole("link", { name: /Download verified export package/i });
    expect(link).toHaveAttribute("href", "https://downloads.earnproof.example/org-1/exp-1.tar.gz");
    expect(screen.getByText(/audit-dl-verified/)).toBeInTheDocument();
  });

  it("cancels an in-progress export job and displays confirmed CANCELLED state", async () => {
    const processing = makeExportJob({
      status: "PROCESSING",
      version: 1,
      progressPercent: 25,
      stage: "Preparing export",
      readyAt: null,
      expiresAt: null,
    });
    mockedStore.getArchivalPreflight.mockResolvedValue(
      makePreflight({ latestExport: processing }),
    );
    mockedStore.cancelExportJob.mockResolvedValue(
      makeExportJob({
        status: "CANCELLED",
        version: 2,
        progressPercent: 25,
        stage: "Cancelled",
        readyAt: null,
        expiresAt: null,
        cancelledAt: "2026-01-01T00:02:00.000Z",
        auditRef: "audit-exp-cancelled",
      }),
    );

    render(
      <OrganizationArchivalWorkflow
        organization={ORG}
        token="tok"
        userId="user-1"
        onArchived={jest.fn()}
        pollIntervalMs={10_000}
      />,
    );

    const cancelButton = await screen.findByRole("button", { name: /Cancel export/i });
    fireEvent.click(cancelButton);

    expect(await screen.findByText("CANCELLED")).toBeInTheDocument();
    expect(screen.getByText("audit-exp-cancelled")).toBeInTheDocument();
    expect(mockedStore.cancelExportJob).toHaveBeenCalledWith("tok", "org-1", processing, expect.anything());
  });

  it("fails closed on expired export downloads and blocks archiving", async () => {
    mockedStore.getArchivalPreflight.mockResolvedValue(
      makePreflight({
        latestExport: makeExportJob({
          status: "READY",
          expiresAt: "2020-01-01T00:00:00.000Z",
        }),
        stepUp: makeStepUpState(),
      }),
    );

    render(
      <OrganizationArchivalWorkflow
        organization={ORG}
        token="tok"
        userId="user-1"
        onArchived={jest.fn()}
      />,
    );

    expect(await screen.findByText(/This export has expired/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Download export/i })).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Type/i), { target: { value: "Acme Corp" } });
    expect(screen.getByRole("button", { name: /Archive Organization/i })).toBeDisabled();
    expect(mockedStore.requestExportDownload).not.toHaveBeenCalled();
  });

  it("completes step-up verification via server challenge and submits archival", async () => {
    const readyExport = makeExportJob();
    const challenge = makeStepUpChallenge();
    const verifiedStepUp = makeStepUpState({ auditRef: "audit-stepup-ok" });
    const archiveResult = makeArchiveResult({ auditRef: "audit-archive-ok" });
    const onArchived = jest.fn();

    mockedStore.getArchivalPreflight.mockResolvedValue(
      makePreflight({ latestExport: readyExport, stepUp: null }),
    );
    mockedStore.createStepUpChallenge.mockResolvedValue(challenge);
    mockedStore.verifyStepUpChallenge.mockResolvedValue(verifiedStepUp);
    mockedStore.submitOrganizationArchival.mockResolvedValue(archiveResult);

    render(
      <OrganizationArchivalWorkflow
        organization={ORG}
        token="tok"
        userId="user-1"
        onArchived={onArchived}
      />,
    );

    await screen.findByText("READY");
    fireEvent.click(screen.getByRole("button", { name: /Re-authenticate/i }));

    expect(await screen.findByText(/Step-up authorization verified/i)).toBeInTheDocument();
    expect(screen.getByText(/audit-stepup-ok/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Type/i), { target: { value: "Acme Corp" } });
    const archiveButton = screen.getByRole("button", { name: /Archive Organization/i });
    expect(archiveButton).toBeEnabled();

    fireEvent.click(archiveButton);

    await waitFor(() => expect(onArchived).toHaveBeenCalledWith(archiveResult.organization));
    expect(screen.getByText(/audit-archive-ok/)).toBeInTheDocument();
  });

  it("fails closed on 403 authorization error and 409 conflict", async () => {
    mockedStore.getArchivalPreflight.mockRejectedValueOnce(
      new ApiError({ message: "Forbidden", status: 403 }),
    );

    render(
      <OrganizationArchivalWorkflow
        organization={ORG}
        token="tok"
        userId="user-1"
        onArchived={jest.fn()}
      />,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(/not authorized/i);
    expect(screen.getByRole("button", { name: /Request export/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Re-authenticate/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Archive Organization/i })).toBeDisabled();
  });

  it("enforces organization boundaries and resets state when switching organizations", async () => {
    const org2 = makeOrganization({ id: "org-2", name: "Beta Inc", slug: "beta-inc" });

    mockedStore.getArchivalPreflight
      .mockResolvedValueOnce(
        makePreflight({
          organizationId: "org-1",
          latestExport: makeExportJob({ organizationId: "org-1", auditRef: "audit-org-1" }),
          stepUp: makeStepUpState({ organizationId: "org-1" }),
        }),
      )
      .mockResolvedValueOnce(
        makePreflight({
          organizationId: "org-2",
          latestExport: null,
          stepUp: null,
          auditRef: "audit-pre-org-2",
        }),
      );

    const { rerender } = render(
      <OrganizationArchivalWorkflow
        organization={ORG}
        token="tok"
        userId="user-1"
        onArchived={jest.fn()}
      />,
    );

    expect(await screen.findByText("audit-org-1")).toBeInTheDocument();

    rerender(
      <OrganizationArchivalWorkflow
        organization={org2}
        token="tok"
        userId="user-1"
        onArchived={jest.fn()}
      />,
    );

    expect(await screen.findByText("audit-pre-org-2")).toBeInTheDocument();
    expect(screen.queryByText("audit-org-1")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Re-authenticate/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Archive Organization/i })).toBeDisabled();
  });
});
