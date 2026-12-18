"use client";

import {
  evaluateCrossNetworkIdentity,
  type CrossNetworkIdentityInput,
} from "@/lib/network/cross-network-identity";

const SOURCE_LABELS: Record<string, string> = {
  wallet: "Wallet",
  contract: "Contract",
  issuer: "Issuer",
  proof: "Proof",
};

/**
 * Cross-network identity mismatch warning.
 *
 * Rendered before protected actions whenever wallet, contract, issuer, or
 * proof network identities disagree with the configured network. There is
 * deliberately no dismiss or continue control: the warning cannot be
 * bypassed for mutation, and guidance never suggests an unverified network.
 */
export function CrossNetworkIdentityWarning({
  input,
}: {
  input: CrossNetworkIdentityInput;
}) {
  const result = evaluateCrossNetworkIdentity(input);
  if (result.matches) {
    return null;
  }

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="rounded-lg border border-amber-300/50 bg-amber-300/10 p-4 sm:p-5"
    >
      <h3 className="text-sm font-semibold text-amber-100">
        Network identity mismatch
      </h3>
      <p className="mt-2 text-sm leading-6 text-slate-300">
        {result.guidance}
      </p>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-300">
        {result.mismatches.map((mismatch) => (
          <li key={mismatch.source}>
            {SOURCE_LABELS[mismatch.source]}:{" "}
            {mismatch.reason === "unknown-network"
              ? "network could not be verified"
              : mismatch.reason === "passphrase-mismatch"
                ? `passphrase does not match the configured ${result.configuredNetwork ?? "network"}`
                : `on ${mismatch.reportedNetwork}, expected ${result.configuredNetwork ?? "a verified network"}`}
          </li>
        ))}
      </ul>
    </div>
  );
}
