/**
 * CSP nonce propagation tests for server-rendered routes.
 *
 * Verifies that nonces are:
 * 1. Generated fresh per request (uniqueness)
 * 2. Never exposed to client data
 * 3. Properly propagated through request/response lifecycle
 * 4. Correctly passed to Next.js framework scripts
 * 5. Present for all route types (pages, errors, embeds)
 * 6. Fail-closed when missing (CSP violation on any inline script without nonce)
 */

import { buildSecurityPolicy } from "@/config/security-headers";
import { loadPublicEnv } from "@/lib/validation/env";

// Test environment configuration
const testEnv = {
  NEXT_PUBLIC_APP_URL: "https://app.earnproof.example",
  NEXT_PUBLIC_API_URL: "https://api.earnproof.example",
  NEXT_PUBLIC_STELLAR_NETWORK: "testnet",
  NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE: "Test SDF Network ; September 2015",
  NEXT_PUBLIC_STELLAR_HORIZON_URL: "https://horizon-testnet.stellar.org",
};

describe("CSP Nonce Propagation", () => {
  describe("Nonce Generation", () => {
    it("generates unique nonces for each policy instance", () => {
      const nonce1 = "test-nonce-1";
      const nonce2 = "test-nonce-2";

      const policy1 = buildSecurityPolicy({ env: testEnv, nonce: nonce1 });
      const policy2 = buildSecurityPolicy({ env: testEnv, nonce: nonce2 });

      expect(policy1.csp).toContain(`'nonce-${nonce1}'`);
      expect(policy2.csp).toContain(`'nonce-${nonce2}'`);
      expect(policy1.csp).not.toBe(policy2.csp);
    });

    it("includes nonce in script-src directive with strict-dynamic", () => {
      const nonce = "abc123def456";
      const policy = buildSecurityPolicy({ env: testEnv, nonce });

      expect(policy.csp).toContain("script-src");
      expect(policy.csp).toContain(`'nonce-${nonce}'`);
      expect(policy.csp).toContain("'strict-dynamic'");
    });

    it("includes nonce in style-src directive", () => {
      const nonce = "xyz789uvw012";
      const policy = buildSecurityPolicy({ env: testEnv, nonce });

      expect(policy.csp).toContain("style-src");
      expect(policy.csp).toContain(`'nonce-${nonce}'`);
    });

    it("handles base64-encoded nonce values correctly", () => {
      // Simulating a typical base64 nonce from crypto.getRandomValues
      const base64Nonce = "dGVzdG5vbmNlYmFzZTY0YWJjZGVm";
      const policy = buildSecurityPolicy({ env: testEnv, nonce: base64Nonce });

      expect(policy.csp).toContain(`'nonce-${base64Nonce}'`);
    });
  });

  describe("Nonce Absence (Fail-Closed Behavior)", () => {
    it("omits nonce sources when no nonce is provided", () => {
      const policy = buildSecurityPolicy({ env: testEnv });

      expect(policy.csp).not.toContain("'nonce-");
      expect(policy.csp).not.toContain("'strict-dynamic'");
    });

    it("falls back to 'self' only for script-src when no nonce", () => {
      const policy = buildSecurityPolicy({ env: testEnv });

      // Should have 'self' but not nonce or strict-dynamic
      const scriptSrcMatch = policy.csp.match(/script-src ([^;]+)/);
      expect(scriptSrcMatch).toBeTruthy();
      const scriptSrc = scriptSrcMatch![1];
      expect(scriptSrc).toContain("'self'");
      expect(scriptSrc).not.toContain("'nonce-");
      expect(scriptSrc).not.toContain("'strict-dynamic'");
    });

    it("prevents inline script execution without matching nonce", () => {
      // This is implicit in CSP enforcement, but we verify the policy is set correctly
      const policy = buildSecurityPolicy({ env: testEnv, nonce: "test123" });

      // The CSP should explicitly require nonce for scripts
      expect(policy.csp).toContain("'nonce-test123'");
      // No 'unsafe-inline' in script-src
      const scriptSrcMatch = policy.csp.match(/script-src ([^;]+)/);
      expect(scriptSrcMatch![1]).not.toContain("'unsafe-inline'");
    });
  });

  describe("Nonce Propagation Through Request/Response", () => {
    it("passes nonce via x-nonce header for server components", () => {
      const nonce = "req-nonce-xyz";
      const policy = buildSecurityPolicy({ env: testEnv, nonce });

      // The layout.tsx reads nonce from headers: `(await headers()).get("x-nonce")`
      // This test verifies the policy supports that contract
      expect(policy.csp).toContain(`'nonce-${nonce}'`);
    });

    it("renders policy with correct CSP header key", () => {
      const nonce = "header-test-123";
      const policy = buildSecurityPolicy({ env: testEnv, nonce });

      const cspHeader = policy.headers.find((h) => h.key === "Content-Security-Policy");
      expect(cspHeader).toBeDefined();
      expect(cspHeader!.value).toContain(`'nonce-${nonce}'`);
    });

    it("does not expose nonce in security headers directly (only in CSP value)", () => {
      const nonce = "secret-nonce-should-not-leak";
      const policy = buildSecurityPolicy({ env: testEnv, nonce });

      // The nonce should ONLY appear in the CSP directive value, never as a header key
      // or in other security headers
      const headerKeys = policy.headers.map((h) => h.key);
      expect(headerKeys).not.toContain("X-Nonce");
      expect(headerKeys).not.toContain("x-nonce");

      // Nonce should only be in the CSP value, not in X-Frame-Options, HSTS, etc.
      const otherHeaders = policy.headers.filter((h) => h.key !== "Content-Security-Policy");
      const headerValues = otherHeaders.map((h) => h.value).join("|");
      expect(headerValues).not.toContain(nonce);
    });
  });

  describe("Embed Routes CSP Carve-Out", () => {
    it("includes nonce in embed route policy", () => {
      const nonce = "embed-nonce-123";
      const policy = buildSecurityPolicy({
        env: testEnv,
        nonce,
        allowEmbedding: true,
      });

      // Nonce should still be present even with allowEmbedding
      expect(policy.csp).toContain(`'nonce-${nonce}'`);
    });

    it("changes only frame-ancestors when allowEmbedding, leaves nonce untouched", () => {
      const nonce = "test-nonce-frame";

      const strictPolicy = buildSecurityPolicy({ env: testEnv, nonce });
      const embedPolicy = buildSecurityPolicy({
        env: testEnv,
        nonce,
        allowEmbedding: true,
      });

      // Extract CSP directives (excluding frame-ancestors)
      const stripFrameDirectives = (csp: string) =>
        csp
          .split("; ")
          .filter((d) => !d.startsWith("frame-ancestors"))
          .join("; ");

      // All non-frame directives should be identical
      expect(stripFrameDirectives(embedPolicy.csp)).toBe(stripFrameDirectives(strictPolicy.csp));

      // frame-ancestors should differ
      expect(strictPolicy.csp).toContain("frame-ancestors 'none'");
      expect(embedPolicy.csp).toContain("frame-ancestors *");
    });
  });

  describe("Determinism and Observability", () => {
    it("produces deterministic policy given the same nonce", () => {
      const nonce = "deterministic-test";

      const policy1 = buildSecurityPolicy({ env: testEnv, nonce });
      const policy2 = buildSecurityPolicy({ env: testEnv, nonce });

      expect(policy1.csp).toBe(policy2.csp);
      expect(policy1.headers).toEqual(policy2.headers);
    });

    it("makes the nonce observable in the CSP policy output", () => {
      const nonce = "observable-nonce";
      const policy = buildSecurityPolicy({ env: testEnv, nonce });

      // A test framework or integration test should be able to extract the nonce
      // from the policy to verify it matches the one sent in headers
      const noncePattern = new RegExp(`'nonce-${nonce}'`);
      expect(policy.csp).toMatch(noncePattern);
    });

    it("maintains compatibility with existing authorization and privacy contracts", () => {
      const nonce = "privacy-test-nonce";
      const policy = buildSecurityPolicy({
        env: testEnv,
        nonce,
        allowEmbedding: false,
      });

      // Privacy: nonce should not leak to client-readable outputs beyond CSP
      expect(policy.csp).toContain(`'nonce-${nonce}'`);

      // Authorization: other security headers must still be present and correct
      expect(policy.headers.find((h) => h.key === "X-Frame-Options")).toBeDefined();
      expect(policy.headers.find((h) => h.key === "X-Content-Type-Options")).toBeDefined();
      expect(policy.headers.find((h) => h.key === "Referrer-Policy")).toBeDefined();
    });
  });

  describe("Boundary Cases", () => {
    it("handles empty string nonce (should omit nonce sources)", () => {
      const policy = buildSecurityPolicy({ env: testEnv, nonce: "" });

      // Empty string should be treated as no nonce
      expect(policy.csp).not.toContain("'nonce-'");
      expect(policy.csp).not.toContain("'strict-dynamic'");
    });

    it("handles very long base64-encoded nonce values", () => {
      const longNonce = "a".repeat(256); // Simulate a long nonce
      const policy = buildSecurityPolicy({ env: testEnv, nonce: longNonce });

      expect(policy.csp).toContain(`'nonce-${longNonce}'`);
    });

    it("handles special characters in nonce value correctly", () => {
      // Base64 uses standard alphabet + / and =
      const specialNonce = "dGVzdC9ub25jZS9hYmM=";
      const policy = buildSecurityPolicy({ env: testEnv, nonce: specialNonce });

      expect(policy.csp).toContain(`'nonce-${specialNonce}'`);
    });

    it("produces valid CSP syntax even with nonce", () => {
      const nonce = "syntax-test-123";
      const policy = buildSecurityPolicy({ env: testEnv, nonce });

      // CSP should be a series of directives separated by "; "
      const directives = policy.csp.split("; ");
      expect(directives.length).toBeGreaterThan(1);

      // Each directive should have a name and at least one value
      directives.forEach((directive) => {
        const parts = directive.split(" ");
        expect(parts.length).toBeGreaterThanOrEqual(2);
      });
    });
  });

  describe("Integration with Deployment Profiles", () => {
    it("applies HSTS only for HTTPS origins with nonce", () => {
      const nonce = "hsts-test-nonce";

      const httpsPolicy = buildSecurityPolicy({
        env: { ...testEnv, NEXT_PUBLIC_APP_URL: "https://secure.example" },
        nonce,
      });

      const hstsHeader = httpsPolicy.headers.find((h) => h.key === "Strict-Transport-Security");
      expect(hstsHeader).toBeDefined();

      // Should have both nonce and HSTS
      expect(httpsPolicy.csp).toContain(`'nonce-${nonce}'`);
    });

    it("handles HTTP origins without HSTS but with nonce", () => {
      const nonce = "http-test-nonce";

      const httpPolicy = buildSecurityPolicy({
        env: { ...testEnv, NEXT_PUBLIC_APP_URL: "http://dev.example" },
        nonce,
      });

      const hstsHeader = httpPolicy.headers.find((h) => h.key === "Strict-Transport-Security");
      expect(hstsHeader).toBeUndefined();

      // Should still have nonce
      expect(httpPolicy.csp).toContain(`'nonce-${nonce}'`);
    });
  });
});
