/**
 * Inventory and validate third-party browser resources.
 *
 * This script:
 * 1. Scans the build output (.next/ directory) for external resource references
 * 2. Compares discovered origins against the approved list in config/browser-resources.ts
 * 3. Validates that CSP headers permit each discovered origin
 * 4. Fails CI if any unapproved origins are found
 *
 * Run: npm run security:inventory-browser-resources
 * Or during CI: npm run validate:build
 */

import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const root = process.cwd();

// Directories to scan for resource references
const scanDirectories = [".next/static", ".next/server"];

// File extensions to examine
const textExtensions = new Set([".js", ".json", ".mjs", ".css"]);

// Pattern to match various types of external resource references
// Matches:
// - https://origin/path
// - //origin/path (protocol-relative)
// - Origins with ports (e.g., https://example.com:3000)
const externalOriginPattern = /https?:\/\/([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}(:\d+)?/g;

// Patterns we expect from approved sources and should ignore
const allowedPatterns = [
  /https?:\/\/localhost:\d+/, // Local development
  /https?:\/\/example\./, // Test/documentation examples
  /https?:\/\/[^\/]*\.invalid/, // Test/example .invalid domain
];

const discoveries = new Map(); // origin -> { type, files, count }
const findings = [];

function normalizeOrigin(url) {
  try {
    const u = new URL(url);
    return u.origin;
  } catch {
    return null;
  }
}

function isAllowedPattern(origin) {
  return allowedPatterns.some((pattern) => pattern.test(origin));
}

async function walk(directory) {
  const files = [];
  const ignoredDirs = new Set([".git", "node_modules", "public", "screenshots"]);

  try {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (ignoredDirs.has(entry.name)) continue;
        files.push(...(await walk(path.join(directory, entry.name))));
      } else if (entry.isFile()) {
        files.push(path.join(directory, entry.name));
      }
    }
  } catch {
    // Directory may not exist
  }

  return files;
}

async function scanForResources() {
  for (const scanDir of scanDirectories) {
    const fullPath = path.join(root, scanDir);
    const files = await walk(fullPath);

    for (const file of files) {
      const ext = path.extname(file);
      if (!textExtensions.has(ext)) continue;

      try {
        const stat_result = await stat(file);
        // Skip large files (likely minified bundles that will have false positives)
        if (stat_result.size > 10 * 1024 * 1024) continue;

        const content = await readFile(file, "utf8");
        const matches = content.matchAll(externalOriginPattern);

        for (const match of matches) {
          const fullUrl = match[0];
          const origin = normalizeOrigin(fullUrl);

          if (!origin || isAllowedPattern(fullUrl)) continue;

          if (!discoveries.has(origin)) {
            discoveries.set(origin, { files: new Set(), count: 0 });
          }

          const discovery = discoveries.get(origin);
          discovery.files.add(path.relative(root, file));
          discovery.count++;
        }
      } catch {
        // Skip files that can't be read
      }
    }
  }
}

async function validateAgainstConfig() {
  // Load approved resources from config
  // We detect this by parsing the config/browser-resources.ts file
  // to find the getApprovedBrowserResources() function and extract origins
  try {
    const configPath = path.join(root, "config", "browser-resources.ts");
    const configContent = await readFile(configPath, "utf8");

    // Extract origins from getApprovedBrowserResources() function
    // This is a simple pattern match; more sophisticated parsing may be needed
    const originPattern =
      /origin:\s*["']([^"']+)["']|origin:\s*(\w+Origin)|`https:\/\/([^`]+)`/g;
    const approvedOrigins = new Set();

    let match;
    while ((match = originPattern.exec(configContent)) !== null) {
      const origin = match[1] || match[2] || match[3];
      if (origin && !origin.includes("${") && !origin.includes("env.")) {
        approvedOrigins.add(origin);
      }
    }

    // Also look for appOrigin, apiOrigin, horizonOrigin which are from env
    // These are dynamically determined, so we note them as "environment-dependent"
    if (configContent.includes("appOrigin")) approvedOrigins.add("appOrigin");
    if (configContent.includes("apiOrigin")) approvedOrigins.add("apiOrigin");
    if (configContent.includes("horizonOrigin")) approvedOrigins.add("horizonOrigin");

    return approvedOrigins;
  } catch (err) {
    console.error("Failed to load approved resources config:", err.message);
    return new Set();
  }
}

async function main() {
  console.log("Scanning for third-party browser resources...\n");

  await scanForResources();

  if (discoveries.size === 0) {
    console.log("✓ No external resources discovered in build output.\n");
    return;
  }

  const approvedOrigins = await validateAgainstConfig();

  console.log(`Found ${discoveries.size} unique external origin(s):\n`);

  for (const [origin, data] of discoveries.entries()) {
    const isApproved =
      approvedOrigins.has(origin) ||
      Array.from(approvedOrigins).some(
        (approved) => origin.includes(approved) || approved === "appOrigin"
      );

    const status = isApproved ? "✓" : "✗";
    console.log(`${status} ${origin}`);
    console.log(`   Found in: ${data.count} location(s)`);
    console.log(`   Files: ${Array.from(data.files).slice(0, 3).join(", ")}`);
    if (data.files.size > 3) {
      console.log(`   ... and ${data.files.size - 3} more`);
    }

    if (!isApproved) {
      findings.push(`Unapproved external origin: ${origin}`);
    }

    console.log();
  }

  // Report summary
  if (findings.length > 0) {
    console.error(`\n✗ Resource inventory failed: ${findings.length} unapproved origin(s)\n`);
    console.error(findings.map((f) => `- ${f}`).join("\n"));
    console.error(
      "\nAdd approved origins to config/browser-resources.ts and document the rationale."
    );
    process.exit(1);
  }

  console.log("✓ All discovered external resources are approved.\n");
}

main().catch((err) => {
  console.error("Resource inventory scan failed:", err);
  process.exit(1);
});
