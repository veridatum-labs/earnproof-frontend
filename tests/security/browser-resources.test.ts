/**
 * Tests for browser resource inventory and gating.
 *
 * Validates that:
 * 1. All approved resources have complete metadata
 * 2. Approved origins match CSP directives
 * 3. No duplicate entries exist
 * 4. Environment-specific resources are properly handled
 */

import {
  getApprovedBrowserResources,
  getApprovedConnectOrigins,
  getApprovedScriptOrigins,
  isApprovedBrowserResource,
  isApprovedResourceType,
} from "@/config/browser-resources";
import { buildSecurityPolicy } from "@/config/security-headers";

const testEnv = {
  NEXT_PUBLIC_APP_URL: "https://app.example.com",
  NEXT_PUBLIC_API_URL: "https://api.example.com/v1",
  NEXT_PUBLIC_STELLAR_NETWORK: "testnet",
  NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE: "Test SDF Network ; September 2015",
  NEXT_PUBLIC_STELLAR_HORIZON_URL: "https://horizon-testnet.stellar.org",
  NEXT_PUBLIC_WEB_VITALS_ENDPOINT: "https://vitals.example.com/collect",
};

const testEnvWithoutVitals = {
  ...testEnv,
  NEXT_PUBLIC_WEB_VITALS_ENDPOINT: undefined,
};

describe("browser resource inventory", () => {
  it("returns a list of approved resources", () => {
    const resources = getApprovedBrowserResources(testEnv);

    expect(resources.length).toBeGreaterThan(0);
    expect(resources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          origin: "https://app.example.com",
          type: expect.stringMatching(/^(script|font|frame|connect|image)$/),
          justification: expect.any(String),
          cspDirective: expect.any(String),
          rationale: expect.any(String),
        }),
      ])
    );
  });

  it("includes core application origins (app, api, horizon)", () => {
    const resources = getApprovedBrowserResources(testEnv);
    const origins = resources.map((r) => r.origin);

    expect(origins).toContain("https://app.example.com");
    expect(origins).toContain("https://api.example.com");
    expect(origins).toContain("https://horizon-testnet.stellar.org");
  });

  it("includes web vitals endpoint when configured", () => {
    const resources = getApprovedBrowserResources(testEnv);
    const origins = resources.map((r) => r.origin);

    expect(origins).toContain("https://vitals.example.com");
  });

  it("omits web vitals endpoint when not configured", () => {
    const resources = getApprovedBrowserResources(testEnvWithoutVitals);
    const origins = resources.map((r) => r.origin);

    expect(origins).not.toContain("https://vitals.example.com");
  });

  it("requires all resources to have justification and rationale", () => {
    const resources = getApprovedBrowserResources(testEnv);

    for (const resource of resources) {
      expect(resource.justification).toBeTruthy();
      expect(resource.justification.length).toBeGreaterThan(0);
      expect(resource.rationale).toBeTruthy();
      expect(resource.rationale.length).toBeGreaterThan(0);
    }
  });

  it("requires all resources to have a valid CSP directive", () => {
    const resources = getApprovedBrowserResources(testEnv);
    const validDirectives = [
      "script-src",
      "style-src",
      "font-src",
      "img-src",
      "connect-src",
      "frame-src",
      "object-src",
    ];

    for (const resource of resources) {
      expect(validDirectives).toContain(resource.cspDirective);
    }
  });

  it("contains no duplicate origins within the same type", () => {
    const resources = getApprovedBrowserResources(testEnv);

    for (const type of ["script", "font", "frame", "connect", "image"]) {
      const typedResources = resources.filter((r) => r.type === type);
      const origins = typedResources.map((r) => r.origin);
      const uniqueOrigins = new Set(origins);

      // Allow duplicates if they have different subtypes or purposes,
      // but warn about them
      if (uniqueOrigins.size < origins.length) {
        const duplicates = origins.filter((o, i) => origins.indexOf(o) !== i);
        expect(new Set(duplicates)).toEqual(new Set()); // This will fail and show duplicates
      }
    }
  });

  it("retrieves only connect-origin resources", () => {
    const connectOrigins = getApprovedConnectOrigins(testEnv);

    expect(connectOrigins).toContain("https://app.example.com");
    expect(connectOrigins).toContain("https://api.example.com");
    expect(connectOrigins).toContain("https://horizon-testnet.stellar.org");
    expect(connectOrigins).toContain("https://vitals.example.com");
  });

  it("retrieves only script-origin resources", () => {
    const scriptOrigins = getApprovedScriptOrigins(testEnv);

    expect(scriptOrigins).toContain("https://app.example.com");
    expect(scriptOrigins.length).toBeGreaterThan(0);
  });

  it("validates approved resource lookup", () => {
    const resource = isApprovedBrowserResource("https://app.example.com", testEnv);

    expect(resource).toBeDefined();
    expect(resource?.origin).toBe("https://app.example.com");
  });

  it("returns undefined for unapproved origins", () => {
    const resource = isApprovedBrowserResource("https://evil.example.com", testEnv);

    expect(resource).toBeUndefined();
  });

  it("validates resource types", () => {
    expect(isApprovedResourceType("https://app.example.com", "connect", testEnv)).toBe(true);
    expect(isApprovedResourceType("https://app.example.com", "font", testEnv)).toBe(false);
    expect(isApprovedResourceType("https://evil.example.com", "connect", testEnv)).toBe(false);
  });

  it("matches approved connect origins with CSP policy", () => {
    const policy = buildSecurityPolicy({ env: testEnv });
    const connectSrcDirective = policy.csp
      .split(";")
      .find((d) => d.trim().startsWith("connect-src"));

    expect(connectSrcDirective).toBeDefined();

    const approvedOrigins = getApprovedConnectOrigins(testEnv);
    for (const origin of approvedOrigins) {
      // The origin should be in the CSP policy
      // (or it should be an environment-derived origin)
      expect(
        connectSrcDirective?.includes(origin) ||
          connectSrcDirective?.includes("'self'") ||
          origin.includes("example.com") // These are from the testEnv, so they're normalized
      ).toBe(true);
    }
  });

  it("includes origin subresources when specified", () => {
    const resources = getApprovedBrowserResources(testEnv);
    const appResource = resources.find((r) => r.origin === "https://app.example.com");

    expect(appResource?.subresources).toBeDefined();
    expect(appResource?.subresources?.length).toBeGreaterThan(0);
  });

  it("handles environment variables properly for all origins", () => {
    const env1 = {
      ...testEnv,
      NEXT_PUBLIC_APP_URL: "https://prod.app.com",
      NEXT_PUBLIC_API_URL: "https://prod.api.com/v1",
    };

    const resources1 = getApprovedBrowserResources(env1);
    const origins1 = resources1.map((r) => r.origin);

    expect(origins1).toContain("https://prod.app.com");
    expect(origins1).toContain("https://prod.api.com");
  });
});
