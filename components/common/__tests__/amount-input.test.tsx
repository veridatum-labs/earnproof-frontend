/**
 * @jest-environment jsdom
 */

import { render, screen, fireEvent } from "@testing-library/react";
import { useState } from "react";
import { AmountInput } from "../amount-input";

const NATIVE = { assetCode: "XLM", assetIssuer: null };
const ISSUED = { assetCode: "USDC", assetIssuer: "GISSUER000000000000000000000000000000000000000000000000" };

function ControlledAmountInput(props: Partial<React.ComponentProps<typeof AmountInput>> = {}) {
  const [value, setValue] = useState(props.value ?? "");
  return (
    <AmountInput
      label="Amount"
      value={value}
      onChange={setValue}
      asset={NATIVE}
      {...props}
    />
  );
}

describe("AmountInput", () => {
  it("renders the label and the asset code", () => {
    render(<ControlledAmountInput />);
    expect(screen.getByLabelText("Amount")).toBeInTheDocument();
    expect(screen.getByText("XLM")).toBeInTheDocument();
  });

  it("distinguishes an issued asset from the native asset", () => {
    render(<ControlledAmountInput asset={ISSUED} />);
    expect(screen.getByText("USDC (issued)")).toBeInTheDocument();
  });

  it("calls onChange as the user types", () => {
    render(<ControlledAmountInput />);
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "12.5" } });
    expect(screen.getByLabelText("Amount")).toHaveValue("12.5");
  });

  it("shows a precision error for more than 7 decimal places and marks the field invalid", () => {
    render(<ControlledAmountInput />);
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "1.12345678" } });

    const input = screen.getByLabelText("Amount");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent(/decimal places/);
  });

  it("shows no error for a valid amount", () => {
    render(<ControlledAmountInput value="12.5" />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows an externally supplied error (e.g. a required-field message) when present", () => {
    render(<ControlledAmountInput externalError="Amount is required." />);
    expect(screen.getByRole("alert")).toHaveTextContent("Amount is required.");
  });

  it("prefers its own precision error over an external error when both apply", () => {
    render(
      <ControlledAmountInput value="1.12345678" externalError="Amount is required." />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/decimal places/);
  });

  it("can be disabled", () => {
    render(<ControlledAmountInput disabled />);
    expect(screen.getByLabelText("Amount")).toBeDisabled();
  });

  describe("with copy control", () => {
    it("does not render copy control by default", () => {
      render(<ControlledAmountInput value="12.5" />);
      expect(screen.queryByRole("button", { name: /Copy amount/ })).not.toBeInTheDocument();
    });

    it("renders copy control when showCopyControl is true with valid amount", () => {
      render(<ControlledAmountInput value="12.5" showCopyControl />);
      expect(screen.getByRole("button", { name: /Copy amount/ })).toBeInTheDocument();
    });

    it("does not render copy control for empty amount", () => {
      render(<ControlledAmountInput value="" showCopyControl />);
      expect(screen.queryByRole("button", { name: /Copy amount/ })).not.toBeInTheDocument();
    });

    it("does not render copy control when there is a precision error", () => {
      render(<ControlledAmountInput value="1.12345678" showCopyControl />);
      expect(screen.queryByRole("button", { name: /Copy amount/ })).not.toBeInTheDocument();
    });

    it("formats canonical amount with native asset", () => {
      render(<ControlledAmountInput value="12.5" asset={NATIVE} showCopyControl />);
      const button = screen.getByRole("button", { name: /Copy amount/ });
      expect(button).toHaveAttribute("aria-label", expect.stringContaining("XLM:native"));
      expect(button).toHaveAttribute("aria-label", expect.stringContaining("Stellar Mainnet"));
    });

    it("formats canonical amount with issued asset", () => {
      render(<ControlledAmountInput value="12.5" asset={ISSUED} showCopyControl />);
      const button = screen.getByRole("button", { name: /Copy amount/ });
      expect(button).toHaveAttribute("aria-label", expect.stringContaining("USDC:GISSUER"));
    });

    it("respects network parameter for testnet", () => {
      render(
        <ControlledAmountInput value="12.5" showCopyControl network="testnet" />
      );
      const button = screen.getByRole("button", { name: /Copy amount/ });
      expect(button).toHaveAttribute("aria-label", expect.stringContaining("Stellar Testnet"));
    });

    it("respects network parameter for futurenet", () => {
      render(
        <ControlledAmountInput value="12.5" showCopyControl network="futurenet" />
      );
      const button = screen.getByRole("button", { name: /Copy amount/ });
      expect(button).toHaveAttribute("aria-label", expect.stringContaining("Stellar Futurenet"));
    });

    it("formats round amounts without trailing zeros", () => {
      render(<ControlledAmountInput value="12" showCopyControl />);
      const button = screen.getByRole("button", { name: /Copy amount/ });
      expect(button).toHaveAttribute("aria-label", expect.stringContaining("12 XLM"));
    });

    it("preserves precision in canonical format", () => {
      render(<ControlledAmountInput value="12.1234567" showCopyControl />);
      const button = screen.getByRole("button", { name: /Copy amount/ });
      expect(button).toHaveAttribute("aria-label", expect.stringContaining("12.1234567"));
    });
  });
});
