/**
 * Integration tests for browser resource inventory and CSP alignment.
 *
 * These tests validate that:
 * 1. Browser resources config and CSP headers stay synchronized
 * 2. Approved resources are properly documented
 * 3. CSP violations would only occur for unapproved origins
 */

import { buildSecurityPolicy } from "@/config/security-headers";
import {
  getApprovedBrowserResources,
  getApprovedConnectOrigins,
  isApprovedBrowserResource,
} from "@/config/browser-resources";

const testEnv = {
  NEXT_PUBLIC_APP_URL: "https://app.example.com",
  NEXT_PUBLIC_API_URL: "https://api.example.com/v1",
  NEXT_PUBLIC_STELLAR_NETWORK: "testnet",
  NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE: "Test SDF Network ; September 2015",
  NEXT_PUBLIC_STELLAR_HORIZON_URL: "https://horizon-testnet.stellar.org",
  NEXT_PUBLIC_WEB_VITALS_ENDPOINT: "https://vitals.example.com/collect",
};

describe("browser resources and CSP alignment", () => {
  it("CSP connect-src includes all approved connect origins", () => {
    const policy = buildSecurityPolicy({ env: testEnv });
    const connectDirective = policy.csp
      .split(";")
      .find((d) => d.trim().startsWith("connect-src"));

    expect(connectDirective).toBeDefined();

    const approvedOrigins = getApprovedConnectOrigins(testEnv);
    for (const origin of approvedOrigins) {
      // Each approved origin should be in the CSP (or be represented by 'self')
      const isInCSP =
        connectDirective?.includes(origin) || 
        origin === "https://app.example.com" && connectDirective?.includes("'self'");

      expect(isInCSP).toBe(true);
    }
  });

  it("CSP policy is deterministic across builds", () => {
    const policy1 = buildSecurityPolicy({ env: testEnv });
    const policy2 = buildSecurityPolicy({ env: testEnv });

    expect(policy1.csp).toBe(policy2.csp);
  });

  it("approved resources have no gaps in documentation", () => {
    const resources = getApprovedBrowserResources(testEnv);

    for (const resource of resources) {
      // Each resource must be fully documented
      expect(resource.origin).toMatch(/^https?:\/\//);
      expect(resource.type).toMatch(/^(script|font|frame|connect|image)$/);
      expect(resource.justification.length).toBeGreaterThan(10);
      expect(resource.cspDirective).toMatch(/-(src|ancestors)$/);
      expect(resource.rationale.length).toBeGreaterThan(5);
    }
  });

  it("connect origins list matches security policy connect-src", () => {
    const policy = buildSecurityPolicy({ env: testEnv });
    const approvedOrigins = getApprovedConnectOrigins(testEnv);

    // The connect-src directive should contain all approved origins
    // (formatted as space-separated list within the directive)
    expect(policy.connectSrc).toEqual(expect.arrayContaining(approvedOrigins));
  });

  it("rejects unapproved origins", () => {
    const unapprovedOrigins = [
      "https://evil.example.com",
      "https://tracker.example.com",
      "https://cdn.malicious.com",
    ];

    for (const origin of unapprovedOrigins) {
      const resource = isApprovedBrowserResource(origin, testEnv);
      expect(resource).toBeUndefined();
    }
  });

  it("environment-specific URLs are dynamically resolved", () => {
    const env1 = {
      ...testEnv,
      NEXT_PUBLIC_APP_URL: "https://prod.earnproof.com",
      NEXT_PUBLIC_API_URL: "https://api.prod.earnproof.com/v1",
    };

    const env2 = {
      ...testEnv,
      NEXT_PUBLIC_APP_URL: "https://staging.earnproof.com",
      NEXT_PUBLIC_API_URL: "https://api.staging.earnproof.com/v1",
    };

    const resources1 = getApprovedBrowserResources(env1);
    const resources2 = getApprovedBrowserResources(env2);

    const origins1 = resources1.map((r) => r.origin);
    const origins2 = resources2.map((r) => r.origin);

    // Different environments should have different origins
    expect(origins1).not.toEqual(origins2);
    expect(origins1).toContain("https://prod.earnproof.com");
    expect(origins2).toContain("https://staging.earnproof.com");
  });

  it("CSP default-src is 'self' (restrictive baseline)", () => {
    const policy = buildSecurityPolicy({ env: testEnv });

    expect(policy.csp).toContain("default-src 'self'");
  });

  it("CSP script-src uses nonce and strict-dynamic", () => {
    const nonce = "test-nonce-12345";
    const policy = buildSecurityPolicy({ env: testEnv, nonce });

    expect(policy.csp).toContain(`'nonce-${nonce}'`);
    expect(policy.csp).toContain("'strict-dynamic'");
  });

  it("CSP blocks object-src entirely", () => {
    const policy = buildSecurityPolicy({ env: testEnv });

    expect(policy.csp).toContain("object-src 'none'");
  });

  it("CSP blocks frame-src and embeds (except on embed routes)", () => {
    const normalPolicy = buildSecurityPolicy({ env: testEnv });
    const embedPolicy = buildSecurityPolicy({ env: testEnv, allowEmbedding: true });

    // Normal routes should block framing
    expect(normalPolicy.csp).toContain("frame-ancestors 'none'");
    expect(normalPolicy.headers.some((h) => h.key === "X-Frame-Options" && h.value === "DENY")).toBe(
      true
    );

    // Embed routes allow framing
    expect(embedPolicy.csp).toContain("frame-ancestors *");
    expect(embedPolicy.headers.some((h) => h.key === "X-Frame-Options")).toBe(false);
  });

  it("approved resources subresources are documented when specified", () => {
    const resources = getApprovedBrowserResources(testEnv);
    const resourcesWithSubresources = resources.filter((r) => r.subresources);

    for (const resource of resourcesWithSubresources) {
      expect(resource.subresources).toBeDefined();
      expect(Array.isArray(resource.subresources)).toBe(true);
      expect(resource.subresources!.length).toBeGreaterThan(0);
    }
  });

  it("CSP requires Trusted Types for script and html sinks", () => {
    const policy = buildSecurityPolicy({ env: testEnv });

    expect(policy.csp).toContain("require-trusted-types-for 'script' 'html'");
  });

  it("CSP upgrade-insecure-requests when HTTPS", () => {
    const httpsEnv = {
      ...testEnv,
      NEXT_PUBLIC_APP_URL: "https://app.example.com",
    };

    const httpEnv = {
      ...testEnv,
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    };

    const httpsPolicy = buildSecurityPolicy({ env: httpsEnv });
    const httpPolicy = buildSecurityPolicy({ env: httpEnv });

    expect(httpsPolicy.csp).toContain("upgrade-insecure-requests");
    expect(httpPolicy.csp).not.toContain("upgrade-insecure-requests");
  });
});
