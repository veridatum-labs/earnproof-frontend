/**
 * @jest-environment jsdom
 */

import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ApiError } from "@/lib/errors";
import { PrivacyRequestStatusWorkspace } from "../privacy-request-status-workspace";
import * as privacyApi from "@/lib/api/privacy-requests";
import * as freighterSign from "@/lib/wallet/freighter-sign";
import {
  makeDeletionRequest,
  makeIdentityChallenge,
  makeIdentityConfirmation,
  makePrivacyListResponse,
  makePrivacyRequest,
  makePrivacyResult,
  TEST_USER_ID,
  TEST_WALLET,
} from "@/tests/fixtures/privacy-requests-api";

jest.mock("@/lib/api/privacy-requests", () => {
  const actual = jest.requireActual("@/lib/api/privacy-requests");
  return {
    ...actual,
    listPrivacyRequests: jest.fn(),
    createPrivacyRequest: jest.fn(),
    createPrivacyIdentityChallenge: jest.fn(),
    verifyPrivacyIdentityChallenge: jest.fn(),
    retrievePrivacyRequestResult: jest.fn(),
  };
});

jest.mock("@/lib/wallet/freighter-sign", () => ({
  connectFreighterWallet: jest.fn(),
  signFreighterMessage: jest.fn(),
}));

const mockedApi = privacyApi as jest.Mocked<typeof privacyApi>;
const mockedFreighter = freighterSign as jest.Mocked<typeof freighterSign>;

describe("PrivacyRequestStatusWorkspace", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockedFreighter.connectFreighterWallet.mockResolvedValue(TEST_WALLET);
    mockedFreighter.signFreighterMessage.mockResolvedValue("sig-privacy");
  });

  it("displays immutable-ledger disclosure and requires acknowledgement before submitting DELETION", async () => {
    mockedApi.listPrivacyRequests.mockResolvedValue(makePrivacyListResponse());
    mockedApi.createPrivacyRequest.mockResolvedValue(makeDeletionRequest());

    render(
      <PrivacyRequestStatusWorkspace
        token="tok-1"
        userId={TEST_USER_ID}
        walletAddress={TEST_WALLET}
      />,
    );

    await screen.findByText(/No privacy requests have been submitted yet/i);

    fireEvent.change(screen.getByLabelText(/Request type/i), { target: { value: "DELETION" } });

    expect(
      screen.getByText(/Immutable Stellar ledger transactions, on-chain anchors, and cryptographic commitments cannot be deleted/i),
    ).toBeInTheDocument();

    const submitButton = screen.getByRole("button", { name: /Submit privacy request/i });
    expect(submitButton).toBeDisabled();

    fireEvent.click(screen.getByLabelText(/I understand that immutable ledger data cannot be deleted/i));
    expect(submitButton).toBeEnabled();

    fireEvent.click(submitButton);

    await waitFor(() =>
      expect(mockedApi.createPrivacyRequest).toHaveBeenCalledWith(
        "tok-1",
        TEST_USER_ID,
        expect.objectContaining({ type: "DELETION", acknowledgedImmutableLedger: true }),
        expect.any(String),
        expect.anything(),
      ),
    );
    expect(
      await screen.findByText(/Off-chain data deletion request submitted \(audit ref: audit-del-1\)/i),
    ).toBeInTheDocument();
  });

  it("blocks result retrieval until recent identity confirmation succeeds, then displays verified download", async () => {
    const readyRequest = makePrivacyRequest();
    const challenge = makeIdentityChallenge();
    const confirmation = makeIdentityConfirmation();
    const result = makePrivacyResult();

    mockedApi.listPrivacyRequests.mockResolvedValue(
      makePrivacyListResponse({ requests: [readyRequest], identityConfirmation: null }),
    );
    mockedApi.createPrivacyIdentityChallenge.mockResolvedValue(challenge);
    mockedApi.verifyPrivacyIdentityChallenge.mockResolvedValue(confirmation);
    mockedApi.retrievePrivacyRequestResult.mockResolvedValue(result);

    render(
      <PrivacyRequestStatusWorkspace
        token="tok-1"
        userId={TEST_USER_ID}
        walletAddress={TEST_WALLET}
      />,
    );

    const retrieveButton = await screen.findByRole("button", { name: /Retrieve result/i });
    expect(retrieveButton).toBeDisabled();
    expect(screen.getByText(/Confirm identity above to retrieve this result/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Confirm identity/i }));
    expect(await screen.findByText(/Identity confirmed for result retrieval/i)).toBeInTheDocument();

    expect(screen.getByRole("button", { name: /Retrieve result/i })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: /Retrieve result/i }));

    const link = await screen.findByRole("link", { name: /Download verified privacy result/i });
    expect(link).toHaveAttribute("href", "https://downloads.earnproof.example/privacy/priv-req-1.zip");
    expect(screen.getByText(/audit-res-1/)).toBeInTheDocument();
  });

  it("renders status timeline, overdue deadline badge, and expired result fail-closed alert", async () => {
    const expiredOverdueRequest = makePrivacyRequest({
      id: "priv-exp-1",
      status: "READY",
      dueAt: "2020-01-01T00:00:00.000Z",
      resultAvailable: true,
      resultExpiresAt: "2020-01-02T00:00:00.000Z",
    });

    mockedApi.listPrivacyRequests.mockResolvedValue(
      makePrivacyListResponse({
        requests: [expiredOverdueRequest],
        identityConfirmation: makeIdentityConfirmation(),
      }),
    );

    render(
      <PrivacyRequestStatusWorkspace
        token="tok-1"
        userId={TEST_USER_ID}
        walletAddress={TEST_WALLET}
      />,
    );

    expect(await screen.findByText("Overdue")).toBeInTheDocument();
    expect(screen.getByText(/Status timeline/i)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/Result availability window has expired/i);
    expect(screen.queryByRole("button", { name: /Retrieve result/i })).not.toBeInTheDocument();
  });

  it("fails closed on 401/403 authorization error and disables mutations", async () => {
    mockedApi.listPrivacyRequests.mockRejectedValue(
      new ApiError({ message: "Unauthorized", status: 401 }),
    );

    render(
      <PrivacyRequestStatusWorkspace
        token="tok-1"
        userId={TEST_USER_ID}
        walletAddress={TEST_WALLET}
      />,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(/Authentication required/i);
    expect(screen.getByRole("button", { name: /Confirm identity/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Submit privacy request/i })).toBeDisabled();
  });
});
