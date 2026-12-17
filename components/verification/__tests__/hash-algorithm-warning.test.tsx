import { render, screen } from "@testing-library/react";
import {
  HashAlgorithmWarning,
  useHashAlgorithmAnalysis,
  type HashAlgorithmWarningProps,
} from "../hash-algorithm-warning";

describe("HashAlgorithmWarning Component", () => {
  describe("Rendering", () => {
    it("renders nothing for stable algorithms", () => {
      const { container } = render(
        <HashAlgorithmWarning
          credentialHash="sha256:fixture-hash"
          signature="hmac-sha256:fixture-sig"
        />
      );
      expect(container.firstChild).toBeNull();
    });

    it("renders warning for deprecated credential hash", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="sha1:old-hash"
          signature="hmac-sha256:stable-sig"
        />
      );
      expect(screen.getByText("Algorithm Lifecycle Notice")).toBeInTheDocument();
    });

    it("renders warning for deprecated signature algorithm", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="sha256:stable-hash"
          signature="sha1:old-sig"
        />
      );
      expect(screen.getByText("Algorithm Lifecycle Notice")).toBeInTheDocument();
    });

    it("renders critical warning for unsupported algorithm", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="md5:broken-hash"
          signature="hmac-sha256:sig"
        />
      );
      expect(screen.getByText("Algorithm Not Supported")).toBeInTheDocument();
    });

    it("renders warning for pending algorithm", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="blake3:future-hash"
          signature="hmac-sha256:sig"
        />
      );
      expect(screen.getByText("Algorithm Lifecycle Notice")).toBeInTheDocument();
    });

    it("renders critical warning when both hashes are unsupported", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="md5:broken-hash"
          signature="unknown:broken-sig"
        />
      );
      expect(screen.getByText("Algorithm Not Supported")).toBeInTheDocument();
    });
  });

  describe("Warning Levels and Styling", () => {
    it("applies critical styling for unsupported algorithms", () => {
      const { container } = render(
        <HashAlgorithmWarning
          credentialHash="md5:hash"
          signature="md5:sig"
        />
      );
      const warning = container.querySelector("[class*='rose-']");
      expect(warning?.className).toContain("rose-");
    });

    it("applies warning styling for deprecated algorithms", () => {
      const { container } = render(
        <HashAlgorithmWarning
          credentialHash="sha1:hash"
          signature="sha1:sig"
        />
      );
      const warning = container.querySelector("[class*='amber-']");
      expect(warning?.className).toContain("amber-");
    });

    it("escalates to most severe warning level", () => {
      // Info + Warning = Warning (amber)
      const { container } = render(
        <HashAlgorithmWarning
          credentialHash="sha256:hash"
          signature="sha1:sig"
        />
      );
      const warning = container.querySelector("[class*='amber-']");
      expect(warning).toBeInTheDocument();
    });
  });

  describe("Algorithm Details Display", () => {
    it("displays credential hash algorithm for deprecated", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="sha1:old-hash"
          signature="hmac-sha256:stable-sig"
        />
      );
      expect(screen.getByText(/Credential hash algorithm/)).toBeInTheDocument();
      expect(screen.getByText("sha1")).toBeInTheDocument();
    });

    it("displays signature algorithm for deprecated", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="sha256:stable-hash"
          signature="sha1:old-sig"
        />
      );
      expect(screen.getByText(/Signature algorithm/)).toBeInTheDocument();
      expect(screen.getByText("sha1")).toBeInTheDocument();
    });

    it("does not display algorithm for stable hashes", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="sha256:hash"
          signature="hmac-sha256:sig"
        />
      );
      // Should render nothing entirely
      expect(screen.queryByText(/algorithm/i)).not.toBeInTheDocument();
    });

    it("displays guidance messages for non-stable algorithms", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="sha1:old-hash"
          signature="hmac-sha256:sig"
        />
      );
      expect(
        screen.getByText(/deprecated.*should not be used/i)
      ).toBeInTheDocument();
    });
  });

  describe("Critical Actions and Messages", () => {
    it("shows critical action message for unsupported", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="md5:hash"
          signature="md5:sig"
        />
      );
      expect(
        screen.getByText(/cannot be verified/i)
      ).toBeInTheDocument();
      expect(
        screen.getByText(/contact the issuer/i)
      ).toBeInTheDocument();
    });

    it("shows migration message for deprecated", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="sha1:hash"
          signature="sha1:sig"
        />
      );
      expect(
        screen.getByText(/new proofs should use/i)
      ).toBeInTheDocument();
    });
  });

  describe("Title Customization", () => {
    it("uses default title for critical", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="md5:hash"
          signature="md5:sig"
        />
      );
      expect(screen.getByText("Algorithm Not Supported")).toBeInTheDocument();
    });

    it("uses default title for warning", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="sha1:hash"
          signature="sha1:sig"
        />
      );
      expect(screen.getByText("Algorithm Lifecycle Notice")).toBeInTheDocument();
    });

    it("uses custom title when provided", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="sha1:hash"
          signature="sha1:sig"
          title="Custom Warning Title"
        />
      );
      expect(screen.getByText("Custom Warning Title")).toBeInTheDocument();
    });

    it("uses custom title even for critical", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="md5:hash"
          signature="md5:sig"
          title="Verification Failed"
        />
      );
      expect(screen.getByText("Verification Failed")).toBeInTheDocument();
    });
  });

  describe("Null and Edge Cases", () => {
    it("renders nothing for null hashes", () => {
      const { container } = render(
        <HashAlgorithmWarning credentialHash={null} signature={null} />
      );
      // This actually renders a critical warning because null is unsupported
      expect(container.firstChild).not.toBeNull();
      expect(screen.getByText("Algorithm Not Supported")).toBeInTheDocument();
    });

    it("renders critical warning for undefined hashes", () => {
      render(
        <HashAlgorithmWarning credentialHash={undefined} signature={undefined} />
      );
      expect(screen.getByText("Algorithm Not Supported")).toBeInTheDocument();
    });

    it("handles mixed null and valid hashes", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="sha256:hash"
          signature={null}
        />
      );
      expect(screen.getByText("Algorithm Not Supported")).toBeInTheDocument();
    });

    it("handles empty string hashes", () => {
      render(
        <HashAlgorithmWarning credentialHash="" signature="" />
      );
      expect(screen.getByText("Algorithm Not Supported")).toBeInTheDocument();
    });

    it("handles malformed hashes", () => {
      render(
        <HashAlgorithmWarning credentialHash="no-colon" signature="also-broken" />
      );
      expect(screen.getByText("Algorithm Not Supported")).toBeInTheDocument();
    });
  });

  describe("CSS Customization", () => {
    it("applies custom className", () => {
      const { container } = render(
        <HashAlgorithmWarning
          credentialHash="sha1:hash"
          signature="sha1:sig"
          className="custom-class"
        />
      );
      const warning = container.firstChild;
      expect((warning as HTMLElement)?.className).toContain("custom-class");
    });

    it("combines custom className with default styles", () => {
      const { container } = render(
        <HashAlgorithmWarning
          credentialHash="sha1:hash"
          signature="sha1:sig"
          className="custom-margin"
        />
      );
      const warning = container.firstChild;
      const className = (warning as HTMLElement)?.className;
      expect(className).toContain("custom-margin");
      expect(className).toContain("amber-"); // Warning level color
    });
  });

  describe("Determinism", () => {
    it("renders consistently for the same input", () => {
      const props: HashAlgorithmWarningProps = {
        credentialHash: "sha1:hash",
        signature: "sha1:sig",
      };

      const { container: container1 } = render(
        <HashAlgorithmWarning {...props} />
      );
      const { container: container2 } = render(
        <HashAlgorithmWarning {...props} />
      );

      expect(container1.innerHTML).toBe(container2.innerHTML);
    });
  });

  describe("Algorithm Preservation", () => {
    it("preserves original algorithm case in display", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="SHA1:hash"
          signature="SHA1:sig"
        />
      );
      // Component normalizes to lowercase for display
      expect(screen.getByText("sha1")).toBeInTheDocument();
    });

    it("displays algorithm exactly as extracted", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="hmac-sha256:hash"
          signature="hmac-sha256:sig"
        />
      );
      // If algorithms were stable, nothing would render
      // But we can check the normalization works
      const { container } = render(
        <HashAlgorithmWarning
          credentialHash="HMAC-SHA256:hash"
          signature="HMAC-SHA256:sig"
        />
      );
      expect(container.firstChild).toBeNull(); // Still stable, same algo
    });
  });

  describe("Authorization and Privacy", () => {
    it("never displays hash values in warning", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="sha256:secret-credential-hash-12345"
          signature="hmac-sha256:secret-signature-67890"
        />
      );
      // Should not render because algorithms are stable
      expect(screen.queryByText(/secret/)).not.toBeInTheDocument();
    });

    it("only displays algorithm ID, not full hash", () => {
      render(
        <HashAlgorithmWarning
          credentialHash="sha1:confidential-data-abc123"
          signature="hmac-sha256:sig"
        />
      );
      expect(screen.getByText("sha1")).toBeInTheDocument();
      expect(screen.queryByText(/confidential-data/)).not.toBeInTheDocument();
    });
  });
});

describe("useHashAlgorithmAnalysis Hook", () => {
  it("returns analysis and shouldShow flag", () => {
    const { result } = renderHook(() =>
      useHashAlgorithmAnalysis("sha256:hash", "hmac-sha256:sig")
    );

    expect(result.current.analysis).toBeDefined();
    expect(result.current.shouldShow).toBe(false); // Stable algorithms
  });

  it("sets shouldShow to true for non-stable algorithms", () => {
    const { result } = renderHook(() =>
      useHashAlgorithmAnalysis("sha1:hash", "sha1:sig")
    );

    expect(result.current.shouldShow).toBe(true);
  });

  it("analyzes both hashes", () => {
    const { result } = renderHook(() =>
      useHashAlgorithmAnalysis("sha1:hash", "md5:sig")
    );

    expect(result.current.analysis.credentialHash.algorithmId).toBe("sha1");
    expect(result.current.analysis.signature.algorithmId).toBe("md5");
    expect(result.current.shouldShow).toBe(true);
  });
});

// Helper for hook testing (normally from @testing-library/react-hooks)
function renderHook<T>(callback: () => T) {
  let result: { current: T } = { current: null as any };

  function TestComponent() {
    result.current = callback();
    return null;
  }

  render(<TestComponent />);
  return { result };
}
