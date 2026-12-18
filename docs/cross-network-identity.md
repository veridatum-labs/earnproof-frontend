# Cross-network identity mismatches

`lib/network/cross-network-identity.ts` compares wallet, contract, issuer,
and proof network identities against the configured network before
protected actions.

## Rules

- Mutation is allowed only when every identity agrees with the configured
  network (`canMutate` is exactly `matches`; there is no bypass).
- Unknown or unnormalizable network names are mismatches, never agreement.
- A passphrase that differs from the canonical passphrase for the
  configured network is a mismatch even when network names agree.
- Guidance names only the configured network, and only when it is a known
  verified network (public, testnet, futurenet). When the configured
  network itself cannot be verified, guidance says to contact an
  administrator and never suggests switching networks.
- Evaluation is deterministic; mismatches are reported in wallet,
  contract, issuer, proof order.

`components/wallet/cross-network-identity-warning.tsx` renders the warning
with `role="alert"` and intentionally has no dismiss or continue control.
