import { PageHeading } from "@/components/common/page-heading";
import { pageContainer } from "@/components/common/production-ui";
import { PolicyComparisonWorkbench } from "@/components/proofs/policy-comparison-workbench";
import { PublicShell } from "@/components/layout/public-shell";

const currentPolicy = {
  id: "policy_minimum_income",
  version: 3,
  semantics: {
    authorization: { allowedIssuers: ["issuer_synthetic_a"], requiredRoles: ["VERIFIER"], delegationAllowed: false },
    disclosure: { revealedFields: ["thresholdMet"], hiddenFields: ["incomeAmount", "employer"], predicateOnly: true },
    expiry: { maxAgeSeconds: 86_400, clockSkewSeconds: 30, neverExpires: false },
    revocation: { enabled: true, statusCheck: "required", failOpen: false },
    contract: { contractId: "C_SYNTHETIC_CONTRACT", network: "testnet", schemaVersion: 3, proofType: "minimum-income" },
    verification: { algorithm: "groth16", hashAlgorithm: "sha256", signatureScheme: "ed25519", offlineVerifiable: true },
  },
};

const candidatePolicy = {
  id: "policy_minimum_income",
  version: 4,
  semantics: {
    ...currentPolicy.semantics,
    authorization: { ...currentPolicy.semantics.authorization, delegationAllowed: true },
    disclosure: { ...currentPolicy.semantics.disclosure, revealedFields: ["thresholdMet", "incomeRange"], predicateOnly: false },
  },
};

export default function PolicyComparisonPage() {
  return (
    <PublicShell>
      <section className={`${pageContainer} gap-8 sm:gap-10`}>
        <PageHeading
          description="Compare two proof policy versions by authorization, disclosure, expiry, revocation, contract, and verification semantics before publishing a change."
          eyebrow="Policy workbench"
          title="Proof Policy Comparison"
        />
        <PolicyComparisonWorkbench
          left={currentPolicy}
          right={candidatePolicy}
          leftLabel="Published policy"
          rightLabel="Candidate policy"
        />
      </section>
    </PublicShell>
  );
}
