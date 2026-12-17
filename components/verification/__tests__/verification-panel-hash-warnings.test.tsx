/**
 * Integration tests for hash algorithm warnings in verification panel (#397).
 * Tests that warnings are displayed correctly without changing proof status.
 */

import { render, screen } from "@testing-library/react";
import {
  VerificationPanel,
  type VerifyProofResponse,
} from "../verification-panel";

describe("VerificationPanel — Hash Algorithm Warnings (#397)", () => {
  describe("Proof status is preserved", () => {
    it("displays valid proof with stable algorithms", () => {
      const result: VerifyProofResponse = {
        result: "VALID",
        status: "valid",
        credential: {
          id: "cred-1",
          schemaVersion: "1.0.0",
          subject: { walletHash: "sha256:wallet-hash" },
          claim: {
            operator: "gte",
            thresholdAmount: "100.00",
            assetCode: "USDC",
            assetIssuer: null,
            periodStart: "2024-01-01",
            periodEnd: "2024-12-31",
            qualifyingPaymentCount: 5,
          },
          privacy: {
            exactIncomeHidden: false,
            sourceTransactionsHidden: false,
          },
          issuedAt: "2024-01-01T00:00:00Z",
          expiresAt: "2025-01-01T00:00:00Z",
          proof: {
            type: "HMAC-SHA256",
            credentialHash: "sha256:cred-hash",
            signature: "hmac-sha256:sig",
          },
        },
        proof: {
          id: "proof-1",
          type: "MinimumIncomeProof",
          schemaVersion: "1.0.0",
          network: "testnet",
          issuedAt: "2024-01-01T00:00:00Z",
          expiresAt: "2025-01-01T00:00:00Z",
          revokedAt: null,
        },
      };

      render(<VerificationPanel result={result} />);
      expect(screen.getByText("valid")).toBeInTheDocument();
      // No warning should appear for stable algorithms
      expect(screen.queryByText(/Algorithm Lifecycle/i)).not.toBeInTheDocument();
    });

    it("displays expired proof status even with algorithm warnings", () => {
      const result: VerifyProofResponse = {
        result: "EXPIRED",
        status: "expired",
        credential: {
          id: "cred-1",
          schemaVersion: "1.0.0",
          subject: { walletHash: "sha256:wallet-hash" },
          claim: {
            operator: "gte",
            thresholdAmount: "100.00",
            assetCode: "USDC",
            assetIssuer: null,
            periodStart: "2024-01-01",
            periodEnd: "2024-12-31",
            qualifyingPaymentCount: 5,
          },
          privacy: {
            exactIncomeHidden: false,
            sourceTransactionsHidden: false,
          },
          issuedAt: "2024-01-01T00:00:00Z",
          expiresAt: "2025-01-01T00:00:00Z",
          proof: {
            type: "HMAC-SHA256",
            credentialHash: "sha1:deprecated-hash",
            signature: "hmac-sha256:sig",
          },
        },
        proof: {
          id: "proof-1",
          type: "MinimumIncomeProof",
          schemaVersion: "1.0.0",
          network: "testnet",
          issuedAt: "2024-01-01T00:00:00Z",
          expiresAt: "2025-01-01T00:00:00Z",
          revokedAt: null,
        },
      };

      render(<VerificationPanel result={result} />);
      expect(screen.getByText("expired")).toBeInTheDocument();
      // Status is preserved; warning is shown separately
      expect(screen.getByText(/Algorithm Lifecycle/i)).toBeInTheDocument();
    });

    it("displays revoked proof status with algorithm warnings", () => {
      const result: VerifyProofResponse = {
        result: "REVOKED",
        status: "revoked",
        credential: {
          id: "cred-1",
          schemaVersion: "1.0.0",
          subject: { walletHash: "sha256:wallet-hash" },
          claim: {
            operator: "gte",
            thresholdAmount: "100.00",
            assetCode: "USDC",
            assetIssuer: null,
            periodStart: "2024-01-01",
            periodEnd: "2024-12-31",
            qualifyingPaymentCount: 5,
          },
          privacy: {
            exactIncomeHidden: false,
            sourceTransactionsHidden: false,
          },
          issuedAt: "2024-01-01T00:00:00Z",
          expiresAt: "2025-01-01T00:00:00Z",
          proof: {
            type: "HMAC-SHA256",
            credentialHash: "md5:broken-hash",
            signature: "hmac-sha256:sig",
          },
        },
        proof: {
          id: "proof-1",
          type: "MinimumIncomeProof",
          schemaVersion: "1.0.0",
          network: "testnet",
          issuedAt: "2024-01-01T00:00:00Z",
          expiresAt: "2025-01-01T00:00:00Z",
          revokedAt: "2024-06-01T00:00:00Z",
        },
      };

      render(<VerificationPanel result={result} />);
      expect(screen.getByText("revoked")).toBeInTheDocument();
      // Warning shown but status is unchanged
      expect(screen.getByText(/Algorithm Not Supported/i)).toBeInTheDocument();
    });

    it("displays invalid status with algorithm warnings", () => {
      const result: VerifyProofResponse = {
        result: "INVALID_SIGNATURE",
        status: "invalid",
        credential: {
          id: "cred-1",
          schemaVersion: "1.0.0",
          subject: { walletHash: "sha256:wallet-hash" },
          claim: {
            operator: "gte",
            thresholdAmount: "100.00",
            assetCode: "USDC",
            assetIssuer: null,
            periodStart: "2024-01-01",
            periodEnd: "2024-12-31",
            qualifyingPaymentCount: 5,
          },
          privacy: {
            exactIncomeHidden: false,
            sourceTransactionsHidden: false,
          },
          issuedAt: "2024-01-01T00:00:00Z",
          expiresAt: "2025-01-01T00:00:00Z",
          proof: {
            type: "HMAC-SHA256",
            credentialHash: "sha256:cred-hash",
            signature: "unknown:sig",
          },
        },
        proof: {
          id: "proof-1",
          type: "MinimumIncomeProof",
          schemaVersion: "1.0.0",
          network: "testnet",
          issuedAt: "2024-01-01T00:00:00Z",
          expiresAt: "2025-01-01T00:00:00Z",
          revokedAt: null,
        },
      };

      render(<VerificationPanel result={result} />);
      expect(screen.getByText("invalid")).toBeInTheDocument();
      // Warning for unsupported signature algorithm
      expect(screen.getByText(/Algorithm Not Supported/i)).toBeInTheDocument();
    });
  });

  describe("Algorithm warnings by lifecycle stage", () => {
    it("shows no warning for stable algorithms", () => {
      const result: VerifyProofResponse = {
        result: "VALID",
        status: "valid",
        credential: {
          id: "cred-1",
          schemaVersion: "1.0.0",
          subject: { walletHash: "sha256:wallet-hash" },
          claim: {
            operator: "gte",
            thresholdAmount: "100.00",
            assetCode: "USDC",
            assetIssuer: null,
            periodStart: "2024-01-01",
            periodEnd: "2024-12-31",
            qualifyingPaymentCount: 5,
          },
          privacy: {
            exactIncomeHidden: false,
            sourceTransactionsHidden: false,
          },
          issuedAt: "2024-01-01T00:00:00Z",
          expiresAt: "2025-01-01T00:00:00Z",
          proof: {
            type: "HMAC-SHA256",
            credentialHash: "sha256:hash",
            signature: "hmac-sha256:sig",
          },
        },
        proof: {
          id: "proof-1",
          type: "MinimumIncomeProof",
          schemaVersion: "1.0.0",
          network: "testnet",
          issuedAt: "2024-01-01T00:00:00Z",
          expiresAt: "2025-01-01T00:00:00Z",
          revokedAt: null,
        },
      };

      render(<VerificationPanel result={result} />);
      expect(screen.queryByText(/Algorithm/i)).not.toBeInTheDocument();
    });

    it("shows lifecycle notice for deprecated algorithms", () => {
      const result: VerifyProofResponse = {
        result: "VALID",
        status: "valid",
        credential: {
          id: "cred-1",
          schemaVersion: "1.0.0",
          subject: { walletHash: "sha256:wallet-hash" },
          claim: {
            operator: "gte",
            thresholdAmount: "100.00",
            assetCode: "USDC",
            assetIssuer: null,
            periodStart: "2024-01-01",
            periodEnd: "2024-12-31",
            qualifyingPaymentCount: 5,
          },
          privacy: {
            exactIncomeHidden: false,
            sourceTransactionsHidden: false,
          },
          issuedAt: "2024-01-01T00:00:00Z",
          expiresAt: "2025-01-01T00:00:00Z",
          proof: {
            type: "HMAC-SHA256",
            credentialHash: "sha1:old-hash",
            signature: "hmac-sha256:sig",
          },
        },
        proof: {
          id: "proof-1",
          type: "MinimumIncomeProof",
          schemaVersion: "1.0.0",
          network: "testnet",
          issuedAt: "2024-01-01T00:00:00Z",
          expiresAt: "2025-01-01T00:00:00Z",
          revokedAt: null,
        },
      };

      render(<VerificationPanel result={result} />);
      expect(screen.getByText(/Algorithm Lifecycle Notice/i)).toBeInTheDocument();
      expect(screen.getByText("sha1")).toBeInTheDocument();
      expect(screen.getByText(/deprecated/i)).toBeInTheDocument();
    });

    it("shows unsupported warning for broken algorithms", () => {
      const result: VerifyProofResponse = {
        result: "VALID",
        status: "valid",
        credential: {
          id: "cred-1",
          schemaVersion: "1.0.0",
          subject: { walletHash: "sha256:wallet-hash" },
          claim: {
            operator: "gte",
            thresholdAmount: "100.00",
            assetCode: "USDC",
            assetIssuer: null,
            periodStart: "2024-01-01",
            periodEnd: "2024-12-31",
            qualifyingPaymentCount: 5,
          },
          privacy: {
            exactIncomeHidden: false,
            sourceTransactionsHidden: false,
          },
          issuedAt: "2024-01-01T00:00:00Z",
          expiresAt: "2025-01-01T00:00:00Z",
          proof: {
            type: "HMAC-SHA256",
            credentialHash: "md5:broken",
            signature: "hmac-sha256:sig",
          },
        },
        proof: {
          id: "proof-1",
          type: "MinimumIncomeProof",
          schemaVersion: "1.0.0",
          network: "testnet",
          issuedAt: "2024-01-01T00:00:00Z",
          expiresAt: "2025-01-01T00:00:00Z",
          revokedAt: null,
        },
      };

      render(<VerificationPanel result={result} />);
      expect(screen.getByText(/Algorithm Not Supported/i)).toBeInTheDocument();
      expect(screen.getByText("md5")).toBeInTheDocument();
      expect(screen.getByText(/cannot be verified/i)).toBeInTheDocument();
    });
  });

  describe("Credential data is still displayed", () => {
    it("shows all credential details even with warnings", () => {
      const result: VerifyProofResponse = {
        result: "VALID",
        status: "valid",
        credential: {
          id: "cred-1",
          schemaVersion: "1.0.0",
          subject: { walletHash: "sha256:wallet-hash" },
          claim: {
            operator: "gte",
            thresholdAmount: "100.00",
            assetCode: "USDC",
            assetIssuer: null,
            periodStart: "2024-01-01",
            periodEnd: "2024-12-31",
            qualifyingPaymentCount: 5,
          },
          privacy: {
            exactIncomeHidden: false,
            sourceTransactionsHidden: false,
          },
          issuedAt: "2024-01-01T00:00:00Z",
          expiresAt: "2025-01-01T00:00:00Z",
          proof: {
            type: "HMAC-SHA256",
            credentialHash: "sha1:old-hash",
            signature: "hmac-sha256:sig",
          },
        },
        proof: {
          id: "proof-1",
          type: "MinimumIncomeProof",
          schemaVersion: "1.0.0",
          network: "testnet",
          issuedAt: "2024-01-01T00:00:00Z",
          expiresAt: "2025-01-01T00:00:00Z",
          revokedAt: null,
        },
      };

      render(<VerificationPanel result={result} />);
      
      // Proof ID and details are still shown
      expect(screen.getByText("proof-1")).toBeInTheDocument();
      expect(screen.getByText("testnet")).toBeInTheDocument();
      expect(screen.getByText("100.00")).toBeInTheDocument();
      expect(screen.getByText("USDC")).toBeInTheDocument();
      
      // Warning is shown but doesn't obscure the data
      expect(screen.getByText(/Algorithm Lifecycle/i)).toBeInTheDocument();
    });
  });

  describe("No result handling", () => {
    it("renders nothing when result is null", () => {
      const { container } = render(<VerificationPanel result={null} />);
      expect(container.firstChild).toBeNull();
    });
  });

  describe("Algorithm preservation", () => {
    it("preserves original algorithm identifiers in warnings", () => {
      const result: VerifyProofResponse = {
        result: "VALID",
        status: "valid",
        credential: {
          id: "cred-1",
          schemaVersion: "1.0.0",
          subject: { walletHash: "sha256:wallet-hash" },
          claim: {
            operator: "gte",
            thresholdAmount: "100.00",
            assetCode: "USDC",
            assetIssuer: null,
            periodStart: "2024-01-01",
            periodEnd: "2024-12-31",
            qualifyingPaymentCount: 5,
          },
          privacy: {
            exactIncomeHidden: false,
            sourceTransactionsHidden: false,
          },
          issuedAt: "2024-01-01T00:00:00Z",
          expiresAt: "2025-01-01T00:00:00Z",
          proof: {
            type: "HMAC-SHA256",
            credentialHash: "SHA1:old-hash",
            signature: "HMAC-SHA256:sig",
          },
        },
        proof: {
          id: "proof-1",
          type: "MinimumIncomeProof",
          schemaVersion: "1.0.0",
          network: "testnet",
          issuedAt: "2024-01-01T00:00:00Z",
          expiresAt: "2025-01-01T00:00:00Z",
          revokedAt: null,
        },
      };

      render(<VerificationPanel result={result} />);
      
      // Algorithm is normalized to lowercase for display
      expect(screen.getByText("sha1")).toBeInTheDocument();
      // But the actual proof data is unchanged
      expect(screen.getByText(/sha256:wallet-hash/)).toBeInTheDocument();
    });
  });
});
