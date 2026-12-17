/**
 * @jest-environment jsdom
 */

import { render, screen } from "@testing-library/react";
import { ExportIntegrityStatus } from "@/components/exports/export-integrity-status";
import type { ExportIntegrityVerificationResult } from "@/lib/credentials/verify-export-integrity";

describe("ExportIntegrityStatus", () => {
  describe("fully-verified state", () => {
    it("renders success status with 100% confidence", () => {
      const result: ExportIntegrityVerificationResult = {
        status: "fully-verified",
        manifest: { isValid: true, isPresent: true, version: "1.0" },
        signature: { status: "verified", signerId: "ep-signer-001", algorithm: "HMAC-SHA256" },
        expiry: { status: "valid", expiresAt: "2026-09-15T10:30:00.000Z" },
        artifacts: [
          {
            status: "verified",
            filename: "earnproof-credential.json",
            algorithm: "SHA-256",
            digest: "abc123",
          },
        ],
        fileMembership: {
          isComplete: true,
          missingArtifacts: [],
          unexpectedFiles: [],
        },
        confidence: 100,
        errors: [],
        warnings: [],
      };

      render(<ExportIntegrityStatus result={result} />);

      expect(screen.getByText("Fully Verified")).toBeInTheDocument();
      expect(screen.getByText("100%")).toBeInTheDocument();
      expect(
        screen.getByText(
          "All integrity checks passed. The export has not been modified since it was signed."
        )
      ).toBeInTheDocument();
    });

    it("displays signer information when signature is verified", () => {
      const result: ExportIntegrityVerificationResult = {
        status: "fully-verified",
        manifest: { isValid: true, isPresent: true, version: "1.0" },
        signature: { status: "verified", signerId: "ep-signer-001", algorithm: "HMAC-SHA256" },
        expiry: { status: "valid", expiresAt: "2026-09-15T10:30:00.000Z" },
        artifacts: [],
        fileMembership: {
          isComplete: true,
          missingArtifacts: [],
          unexpectedFiles: [],
        },
        confidence: 100,
        errors: [],
        warnings: [],
      };

      render(<ExportIntegrityStatus result={result} />);

      expect(screen.getByText("Signed By")).toBeInTheDocument();
      expect(screen.getByText("ep-signer-001")).toBeInTheDocument();
      expect(screen.getByText(/HMAC-SHA256/)).toBeInTheDocument();
    });
  });

  describe("partially-verified state", () => {
    it("renders partial verification with warnings", () => {
      const result: ExportIntegrityVerificationResult = {
        status: "partially-verified",
        manifest: { isValid: true, isPresent: true, version: "1.0" },
        signature: { status: "verified", signerId: "ep-signer-001", algorithm: "HMAC-SHA256" },
        expiry: { status: "valid", expiresAt: "2026-09-15T10:30:00.000Z" },
        artifacts: [],
        fileMembership: {
          isComplete: true,
          missingArtifacts: [],
          unexpectedFiles: ["extra-file.txt"],
        },
        confidence: 85,
        errors: [],
        warnings: ["Unexpected files in export: extra-file.txt"],
      };

      render(<ExportIntegrityStatus result={result} />);

      expect(screen.getByText("Partially Verified")).toBeInTheDocument();
      expect(screen.getByText("85%")).toBeInTheDocument();
      expect(screen.getByText("Warnings")).toBeInTheDocument();
      expect(screen.getByText(/Unexpected files/)).toBeInTheDocument();
    });
  });

  describe("invalid state", () => {
    it("displays manifest validation error", () => {
      const result: ExportIntegrityVerificationResult = {
        status: "invalid",
        manifest: { isValid: false, isPresent: true, error: "Invalid format" },
        signature: { status: "unavailable", reason: "No manifest" },
        expiry: { status: "expired", expiresAt: "unknown" },
        artifacts: [],
        fileMembership: {
          isComplete: false,
          missingArtifacts: [],
          unexpectedFiles: [],
        },
        confidence: 0,
        errors: ["Manifest validation failed: Invalid format"],
        warnings: [],
      };

      render(<ExportIntegrityStatus result={result} />);

      expect(screen.getByText("Invalid")).toBeInTheDocument();
      expect(screen.getByText("Invalid manifest structure")).toBeInTheDocument();
      expect(screen.getByText("Invalid format")).toBeInTheDocument();
    });

    it("displays signature verification failure", () => {
      const result: ExportIntegrityVerificationResult = {
        status: "invalid",
        manifest: { isValid: true, isPresent: true, version: "1.0" },
        signature: { status: "invalid", reason: "Signature mismatch" },
        expiry: { status: "valid", expiresAt: "2026-09-15T10:30:00.000Z" },
        artifacts: [],
        fileMembership: {
          isComplete: true,
          missingArtifacts: [],
          unexpectedFiles: [],
        },
        confidence: 50,
        errors: ["Signature verification failed: Signature mismatch"],
        warnings: [],
      };

      render(<ExportIntegrityStatus result={result} />);

      expect(screen.getByText("Invalid")).toBeInTheDocument();
      expect(screen.getByText("Verification Issues")).toBeInTheDocument();
      expect(screen.getByText(/Signature verification failed/)).toBeInTheDocument();
    });

    it("displays missing file errors", () => {
      const result: ExportIntegrityVerificationResult = {
        status: "invalid",
        manifest: { isValid: true, isPresent: true, version: "1.0" },
        signature: { status: "verified", signerId: "ep-signer-001", algorithm: "HMAC-SHA256" },
        expiry: { status: "valid", expiresAt: "2026-09-15T10:30:00.000Z" },
        artifacts: [],
        fileMembership: {
          isComplete: false,
          missingArtifacts: ["file1.json", "file2.json"],
          unexpectedFiles: [],
        },
        confidence: 0,
        errors: ["Export is incomplete: missing file1.json, file2.json"],
        warnings: [],
      };

      render(<ExportIntegrityStatus result={result} />);

      expect(screen.getByText("Missing Files")).toBeInTheDocument();
      expect(screen.getByText("file1.json")).toBeInTheDocument();
      expect(screen.getByText("file2.json")).toBeInTheDocument();
    });

    it("displays checksum mismatch errors with partial hashes", () => {
      const result: ExportIntegrityVerificationResult = {
        status: "invalid",
        manifest: { isValid: true, isPresent: true, version: "1.0" },
        signature: { status: "verified", signerId: "ep-signer-001", algorithm: "HMAC-SHA256" },
        expiry: { status: "valid", expiresAt: "2026-09-15T10:30:00.000Z" },
        artifacts: [
          {
            status: "mismatch",
            filename: "credential.json",
            algorithm: "SHA-256",
            expected: "aaaaaaaaaaaaaaaa0000000000000000",
            actual: "bbbbbbbbbbbbbbbb0000000000000000",
          },
        ],
        fileMembership: {
          isComplete: true,
          missingArtifacts: [],
          unexpectedFiles: [],
        },
        confidence: 25,
        errors: ["Artifact credential.json checksum mismatch"],
        warnings: [],
      };

      render(<ExportIntegrityStatus result={result} />);

      expect(screen.getByText("Artifact Verification")).toBeInTheDocument();
      expect(screen.getByText("credential.json")).toBeInTheDocument();
      expect(screen.getByText(/Expected: aaaaaaaaaaaaaaaa/)).toBeInTheDocument();
      expect(screen.getByText(/Actual: bbbbbbbbbbbbbbbb/)).toBeInTheDocument();
    });
  });

  describe("expired state", () => {
    it("renders expired status", () => {
      const result: ExportIntegrityVerificationResult = {
        status: "expired",
        manifest: { isValid: true, isPresent: true, version: "1.0" },
        signature: { status: "verified", signerId: "ep-signer-001", algorithm: "HMAC-SHA256" },
        expiry: { status: "expired", expiresAt: "2026-08-01T10:30:00.000Z" },
        artifacts: [],
        fileMembership: {
          isComplete: true,
          missingArtifacts: [],
          unexpectedFiles: [],
        },
        confidence: 0,
        errors: ["Export has expired at 2026-08-01T10:30:00.000Z"],
        warnings: [],
      };

      render(<ExportIntegrityStatus result={result} />);

      expect(screen.getByText("Expired")).toBeInTheDocument();
      expect(screen.getByText(/has expired at 2026-08-01/)).toBeInTheDocument();
    });
  });

  describe("unverifiable state", () => {
    it("renders unverifiable status when verification is unavailable", () => {
      const result: ExportIntegrityVerificationResult = {
        status: "unverifiable",
        manifest: { isPresent: false, isValid: false },
        signature: { status: "unavailable", reason: "No manifest present" },
        expiry: { status: "expired", expiresAt: "unknown" },
        artifacts: [
          {
            status: "unavailable",
            filename: "credential.json",
            reason: "Cannot verify without manifest",
          },
        ],
        fileMembership: {
          isComplete: false,
          missingArtifacts: [],
          unexpectedFiles: [],
        },
        confidence: 0,
        errors: [],
        warnings: [],
      };

      render(<ExportIntegrityStatus result={result} />);

      expect(screen.getByText("Unverifiable")).toBeInTheDocument();
      expect(screen.getByText("Export manifest not found")).toBeInTheDocument();
    });
  });

  describe("confidence indicator", () => {
    it("displays confidence percentage", () => {
      const result: ExportIntegrityVerificationResult = {
        status: "fully-verified",
        manifest: { isValid: true, isPresent: true, version: "1.0" },
        signature: { status: "verified", signerId: "ep-signer-001", algorithm: "HMAC-SHA256" },
        expiry: { status: "valid", expiresAt: "2026-09-15T10:30:00.000Z" },
        artifacts: [],
        fileMembership: {
          isComplete: true,
          missingArtifacts: [],
          unexpectedFiles: [],
        },
        confidence: 75,
        errors: [],
        warnings: [],
      };

      render(<ExportIntegrityStatus result={result} />);

      expect(screen.getByText("75%")).toBeInTheDocument();
    });
  });

  describe("accessibility", () => {
    it("has proper semantic structure", () => {
      const result: ExportIntegrityVerificationResult = {
        status: "invalid",
        manifest: { isValid: false, isPresent: true, error: "Test error" },
        signature: { status: "invalid", reason: "Test reason" },
        expiry: { status: "expired", expiresAt: "unknown" },
        artifacts: [],
        fileMembership: {
          isComplete: false,
          missingArtifacts: ["file.json"],
          unexpectedFiles: [],
        },
        confidence: 10,
        errors: ["Test error", "Signature verification failed: Test reason"],
        warnings: [],
      };

      const { container } = render(<ExportIntegrityStatus result={result} />);

      // Should have list elements for errors
      const lists = container.querySelectorAll("ul");
      expect(lists.length).toBeGreaterThan(0);
    });

    it("does not expose sensitive data like private keys", () => {
      const result: ExportIntegrityVerificationResult = {
        status: "fully-verified",
        manifest: { isValid: true, isPresent: true, version: "1.0" },
        signature: { status: "verified", signerId: "ep-signer-001", algorithm: "HMAC-SHA256" },
        expiry: { status: "valid", expiresAt: "2026-09-15T10:30:00.000Z" },
        artifacts: [],
        fileMembership: {
          isComplete: true,
          missingArtifacts: [],
          unexpectedFiles: [],
        },
        confidence: 100,
        errors: [],
        warnings: [],
      };

      const { container } = render(<ExportIntegrityStatus result={result} />);
      const text = container.textContent || "";

      // Should not contain common secret patterns
      expect(text).not.toMatch(/private[\s_]?key/i);
      expect(text).not.toMatch(/secret[\s_]?key/i);
      expect(text).not.toMatch(/password/i);
    });
  });

  describe("custom styling", () => {
    it("applies custom className", () => {
      const result: ExportIntegrityVerificationResult = {
        status: "fully-verified",
        manifest: { isValid: true, isPresent: true, version: "1.0" },
        signature: { status: "verified", signerId: "ep-signer-001", algorithm: "HMAC-SHA256" },
        expiry: { status: "valid", expiresAt: "2026-09-15T10:30:00.000Z" },
        artifacts: [],
        fileMembership: {
          isComplete: true,
          missingArtifacts: [],
          unexpectedFiles: [],
        },
        confidence: 100,
        errors: [],
        warnings: [],
      };

      const { container } = render(
        <ExportIntegrityStatus result={result} className="custom-class" />
      );

      expect(container.querySelector(".custom-class")).toBeInTheDocument();
    });
  });
});
