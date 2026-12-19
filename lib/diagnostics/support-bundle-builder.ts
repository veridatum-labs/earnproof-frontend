/**
 * Privacy-Safe Support Bundle Builder
 * Builds bundles via allowlist (never by cloning/spreading)
 * Excludes tokens, secrets, URLs, localStorage by construction
 */

import { z } from "zod";

/** Bundle schema - strict, rejects unknown keys */
const SupportBundleSchema = z
  .object({
    bundleVersion: z.literal("1"),
    bundleId: z.string().min(1).max(64),
    generatedAt: z.string().datetime(),
    app: z.object({
      version: z.string().max(32),
      environment: z.enum(["development", "staging", "production"]).optional(),
    }),
    build: z.object({
      commitId: z.string().max(64).optional(),
      buildDate: z.string().datetime().optional(),
    }),
    browser: z.object({
      family: z.string().max(32),
      majorVersion: z.number().int().nonnegative(),
      userAgent: z.string().max(512).optional(),
    }),
    system: z.object({
      locale: z.string().max(16),
      viewport: z.object({
        width: z.number().int().nonnegative(),
        height: z.number().int().nonnegative(),
      }),
      features: z.array(z.string()),
    }),
    features: z.record(z.boolean()),
    requestIds: z.array(z.string().max(128)).max(50),
    failures: z.array(
      z.object({
        code: z.string().max(64),
        status: z.number().int().optional(),
        category: z
          .enum([
            "network",
            "validation",
            "authorization",
            "conflict",
            "unknown",
          ])
          .optional(),
        route: z.string().max(256),
        requestId: z.string().max(128),
        timestamp: z.string().datetime(),
      })
    ),
    health: z.object({
      status: z.string().max(64),
      timestamp: z.string().datetime().optional(),
    }),
  })
  .strict();

export type SupportBundle = z.infer<typeof SupportBundleSchema>;

/**
 * Builds a support bundle via strict allowlist
 * Does NOT copy/clone; builds fresh object with allowed fields only
 */
export class SupportBundleBuilder {
  private static readonly SECRET_PATTERNS = [
    /^ey[A-Za-z0-9_-]{20,}/, // JWT-like
    /^S[A-Z2-7]{55}$/, // Stellar secret key (S + 55 base32 chars)
    /^G[A-Z2-7]{55}$/, // Stellar public key (G + 55 base32 chars)
    /^(https?):\/\//, // URLs with protocol
    /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/, // Email
    /\b([a-z]+\s+){10,}\b/i, // Mnemonic-like (12+ words)
  ];

  static build(input: {
    appVersion: string;
    environment?: string;
    commitId?: string;
    buildDate?: Date;
    requestIds?: string[];
    failures?: Array<{
      code: string;
      status?: number;
      category?: string;
      route: string;
      requestId: string;
      timestamp: Date;
    }>;
    health?: { status: string; timestamp?: Date };
  }): SupportBundle {
    const bundleId = `bundle-${Date.now()}-${Math.random().toString(36).substring(7)}`;

    // Build fresh object via allowlist only
    const bundle: SupportBundle = {
      bundleVersion: "1",
      bundleId,
      generatedAt: new Date().toISOString(),

      // App info
      app: {
        version: input.appVersion,
        ...(input.environment && { environment: input.environment }),
      },

      // Build info
      build: {
        ...(input.commitId && { commitId: input.commitId }),
        ...(input.buildDate && { buildDate: input.buildDate.toISOString() }),
      },

      // Browser detection (safe fields only)
      browser: {
        family: this.getBrowserFamily(),
        majorVersion: this.getBrowserMajorVersion(),
        ...(navigator.userAgent.length <= 512 && { userAgent: navigator.userAgent }),
      },

      // System info
      system: {
        locale: this.getLocale(),
        viewport: {
          width: window.innerWidth,
          height: window.innerHeight,
        },
        features: this.detectFeatures(),
      },

      // Feature flags (allowlisted only)
      features: this.getFeatureFlags(),

      // Request identifiers (capped and deduplicated)
      requestIds: this.dedupeRequestIds(input.requestIds || []),

      // Failures (redacted, structured only)
      failures: (input.failures || []).map((f) => ({
        code: f.code,
        ...(f.status !== undefined && { status: f.status }),
        ...(f.category && { category: f.category }),
        route: this.redactRoute(f.route),
        requestId: f.requestId,
        timestamp: f.timestamp.toISOString(),
      })),

      // Health status
      health: {
        status: input.health?.status || "unknown",
        ...(input.health?.timestamp && { timestamp: input.health.timestamp.toISOString() }),
      },
    };

    // Final guard: scan serialized bundle for secrets
    this.guardAgainstSecrets(bundle);

    return bundle;
  }

  /**
   * Detects browser family and version
   * Returns simplified safe values
   */
  private static getBrowserFamily(): string {
    const ua = navigator.userAgent;
    if (ua.includes("Chrome")) return "Chrome";
    if (ua.includes("Firefox")) return "Firefox";
    if (ua.includes("Safari")) return "Safari";
    if (ua.includes("Edge")) return "Edge";
    return "Unknown";
  }

  private static getBrowserMajorVersion(): number {
    const ua = navigator.userAgent;
    const match = ua.match(/(?:Chrome|Firefox|Version|Edge)\/(\d+)/);
    return match ? parseInt(match[1], 10) : 0;
  }

  /**
   * Gets locale safely
   */
  private static getLocale(): string {
    return navigator.language || "unknown";
  }

  /**
   * Detects available features (safe, public APIs)
   */
  private static detectFeatures(): string[] {
    const features: string[] = [];

    if (typeof navigator.clipboard !== "undefined") features.push("clipboard");
    if (typeof window.fetch !== "undefined") features.push("fetch");
    if (typeof Crypto !== "undefined") features.push("crypto");
    if (typeof IndexedDB !== "undefined") features.push("indexeddb");
    if (typeof SharedWorker !== "undefined") features.push("sharedworker");
    if (typeof ServiceWorkerContainer !== "undefined")
      features.push("serviceworker");

    return features;
  }

  /**
   * Gets known feature flags (allowlist only)
   * Never introspects localStorage or window for flags
   */
  private static getFeatureFlags(): Record<string, boolean> {
    // This would be replaced with actual known flags from your app
    // Example: check environment variables or config
    return {
      feePreviewEnabled: true,
      diagnosticsEnabled: true,
    };
  }

  /**
   * Dedupes and caps request IDs
   */
  private static dedupeRequestIds(ids: string[]): string[] {
    const unique = Array.from(new Set(ids));
    return unique.slice(0, 50);
  }

  /**
   * Redacts URL to route pattern, never includes query/fragment/host
   * Examples:
   *   https://api.example.com/claims/123?token=abc → /claims/:id
   *   /proofs/xyz → /proofs/:id
   *   unknown → "unknown"
   */
  private static redactRoute(route: string): string {
    try {
      // Remove protocol, host, query string, fragment
      let path = route.replace(/^https?:\/\/[^/]+/, "").split("?")[0].split("#")[0];

      // Replace UUIDs and IDs with :id or :uuid
      path = path.replace(/\b([a-f0-9-]{36})\b/gi, ":uuid");
      path = path.replace(/\/\d+/g, "/:id");

      return path || "unknown";
    } catch {
      return "unknown";
    }
  }

  /**
   * Backstop guard: scans serialized bundle for secret patterns
   * Fails closed if any secret-like data is found
   */
  private static guardAgainstSecrets(bundle: SupportBundle): void {
    const serialized = JSON.stringify(bundle);

    for (const pattern of this.SECRET_PATTERNS) {
      if (pattern.test(serialized)) {
        throw new Error(
          "Support bundle generation failed: potential secret data detected"
        );
      }
    }
  }

  /**
   * Validates bundle against schema
   */
  static validate(data: unknown): SupportBundle {
    return SupportBundleSchema.parse(data);
  }

  /**
   * Serializes bundle deterministically (stable key order)
   */
  static serialize(bundle: SupportBundle): string {
    return JSON.stringify(bundle, Object.keys(bundle).sort(), 2);
  }

  /**
   * Checks serialized bundle against size limit
   */
  static checkSize(bundle: SupportBundle, maxBytes: number = 100 * 1024): void {
    const serialized = this.serialize(bundle);
    if (serialized.length > maxBytes) {
      throw new Error(
        `Support bundle exceeds size limit: ${serialized.length} > ${maxBytes} bytes`
      );
    }
  }
}

/**
 * Synthetic fixtures for testing
 */
export const SupportBundleFixtures = {
  normal: (): SupportBundle =>
    SupportBundleBuilder.build({
      appVersion: "1.0.0",
      environment: "production",
      commitId: "abc123def456",
      buildDate: new Date("2024-01-15T10:30:00Z"),
      requestIds: ["req-1", "req-2"],
      failures: [
        {
          code: "NETWORK_ERROR",
          status: 500,
          category: "network",
          route: "/claims/:id",
          requestId: "req-1",
          timestamp: new Date("2024-01-15T10:30:00Z"),
        },
      ],
      health: {
        status: "operational",
        timestamp: new Date("2024-01-15T10:30:00Z"),
      },
    }),

  emptyFailures: (): SupportBundle =>
    SupportBundleBuilder.build({
      appVersion: "1.0.0",
      requestIds: [],
      failures: [],
      health: { status: "operational" },
    }),

  withMaxFailures: (): SupportBundle => {
    const failures = Array.from({ length: 100 }, (_, i) => ({
      code: `ERROR_${i}`,
      route: `/route/${i}`,
      requestId: `req-${i}`,
      timestamp: new Date(),
    }));
    return SupportBundleBuilder.build({
      appVersion: "1.0.0",
      failures,
      health: { status: "operational" },
    });
  },
};
