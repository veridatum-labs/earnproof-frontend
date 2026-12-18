/**
 * @jest-environment jsdom
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { ExportChecksumVerifier } from "../export-checksum-verifier";

const ABC_DIGEST =
  "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

describe("ExportChecksumVerifier", () => {
  it("reports success only after the checksum verifies", async () => {
    const onVerified = jest.fn();
    render(
      <ExportChecksumVerifier
        downloadChunks={async () => [new TextEncoder().encode("abc")]}
        filename="proof-export.json"
        onVerified={onVerified}
        serverChecksum={`sha256=${ABC_DIGEST}`}
        totalBytes={3}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Download and verify" }));
    expect(await screen.findByText(/Checksum verified/)).toBeInTheDocument();
    expect(onVerified).toHaveBeenCalledTimes(1);
  });

  it("blocks success and offers retry on mismatch", async () => {
    const onVerified = jest.fn();
    render(
      <ExportChecksumVerifier
        downloadChunks={async () => [new TextEncoder().encode("abd")]}
        filename="proof-export.json"
        onVerified={onVerified}
        serverChecksum={ABC_DIGEST}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Download and verify" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Checksum mismatch/);
    expect(onVerified).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Retry download" })).toBeEnabled();
  });

  it("blocks an unsupported server algorithm without a retry offer", async () => {
    render(
      <ExportChecksumVerifier
        downloadChunks={async () => [new TextEncoder().encode("abc")]}
        filename="proof-export.json"
        serverChecksum={`md5=${"a".repeat(32)}`}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Download and verify" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/unsupported algorithm/);
    expect(screen.queryByRole("button", { name: "Retry download" })).not.toBeInTheDocument();
  });
});
