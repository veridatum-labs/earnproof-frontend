/**
 * Proof policy semantic comparison (#425).
 *
 * Compares two proof policy versions by authorization, disclosure, expiry,
 * revocation, contract, and verification semantics. Unknown fields are always
 * treated as potentially breaking, and private claim material is never read,
 * decoded, or echoed: any field that could carry claim values or secrets is
 * replaced by a presence marker before values are inspected.
 */

export const POLICY_CATEGORIES = [
  "authorization",
  "disclosure",
  "expiry",
  "revocation",
  "contract",
  "verification",
] as const;

export type PolicyCategory = (typeof POLICY_CATEGORIES)[number];

/** Field names that may hold private claim values, ciphertext or secrets. */
const PRIVATE_FIELD_PATTERN =
  /(private.?claim|claim.?values?|ciphertext|encrypted|secret|witness|preimage|raw.?payload|proof.?payload|password|private.?key)/i;

export type PolicyChangeKind = "added" | "removed" | "changed" | "unchanged" | "redacted";

export type PolicySemanticChange = {
  /** Dot path within the policy document, e.g. `disclosure.revealedFields`. */
  path: string;
  kind: PolicyChangeKind;
  /** True when the change can alter who can prove what, or when. */
  breaking: boolean;
  /** Safe, bounded scalar representation. Objects are summarised as type markers. */
  before: string | null;
  after: string | null;
  note?: string;
};

export type PolicyCategoryComparison = {
  category: PolicyCategory;
  breaking: boolean;
  changes: PolicySemanticChange[];
};

export type PolicyComparisonResult = {
  breaking: boolean;
  categories: PolicyCategoryComparison[];
  /** Unknown top-level or category-level fields that triggered a breaking result. */
  unknownFields: string[];
  /** Always true: private claim material is never decoded or included. */
  privateValuesOmitted: true;
  summary: {
    breakingChanges: number;
    totalChanges: number;
    unknownFieldCount: number;
  };
};

export type ProofPolicyDocument = {
  id?: string;
  version?: string | number;
  [key: string]: unknown;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPrivateField(key: string): boolean {
  return PRIVATE_FIELD_PATTERN.test(key);
}

function safeScalar(value: unknown): string | null {
  if (value === null) return "null";
  if (typeof value === "boolean" || typeof value === "number") return String(value);
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return '""';
    return trimmed.length > 80 ? `${trimmed.slice(0, 77)}…` : JSON.stringify(trimmed);
  }
  if (Array.isArray(value)) {
    const items = value.map((entry) => {
      if (isPlainObject(entry)) return "[object]";
      return safeScalar(entry) ?? "null";
    });
    return `[${items.join(", ")}]`;
  }
  if (isPlainObject(value)) return "[object]";
  return "[unknown]";
}

function stableScalar(value: unknown): string {
  if (Array.isArray(value)) {
    return JSON.stringify(
      value.map((entry) =>
        isPlainObject(entry)
          ? "[object]"
          : typeof entry === "string"
            ? entry
            : entry,
      ),
    );
  }
  if (isPlainObject(value)) return "[object]";
  return JSON.stringify(value) ?? "undefined";
}

function categoryObject(policy: ProofPolicyDocument, category: PolicyCategory): Record<string, unknown> | null {
  const container = policy.semantics;
  if (isPlainObject(container)) {
    const value = container[category];
    if (isPlainObject(value)) return value;
    if (value !== undefined && value !== null) return { value };
    return {};
  }
  const direct = policy[category];
  if (isPlainObject(direct)) return direct;
  if (direct !== undefined && direct !== null) return { value: direct };
  return {};
}

function compareCategory(
  category: PolicyCategory,
  left: ProofPolicyDocument,
  right: ProofPolicyDocument,
  unknownFields: string[],
): PolicyCategoryComparison {
  const leftCategory = categoryObject(left, category) ?? {};
  const rightCategory = categoryObject(right, category) ?? {};
  const keys = Array.from(new Set([...Object.keys(leftCategory), ...Object.keys(rightCategory)])).sort();
  const changes: PolicySemanticChange[] = [];

  for (const key of keys) {
    const path = `${category}.${key}`;
    const hasLeft = Object.prototype.hasOwnProperty.call(leftCategory, key);
    const hasRight = Object.prototype.hasOwnProperty.call(rightCategory, key);
    const leftValue = leftCategory[key];
    const rightValue = rightCategory[key];

    if (isPrivateField(key) || isPrivateField(path)) {
      // Presence changes are still meaningful, but the value is never read.
      if (hasLeft !== hasRight) {
        changes.push({
          path,
          kind: "redacted",
          breaking: true,
          before: hasLeft ? "[private value omitted]" : null,
          after: hasRight ? "[private value omitted]" : null,
          note: "Private claim material is never decoded; a presence change is treated as breaking.",
        });
      }
      continue;
    }

    const known = isKnownCategoryField(category, key);
    if (!hasLeft && hasRight) {
      if (!known) unknownFields.push(path);
      changes.push({
        path,
        kind: "added",
        breaking: true,
        before: null,
        after: safeScalar(rightValue),
        note: known
          ? "Field added; new semantics must be reviewed as potentially breaking."
          : "Unknown field added; unknown fields are treated as potentially breaking.",
      });
      continue;
    }
    if (hasLeft && !hasRight) {
      if (!known) unknownFields.push(path);
      changes.push({
        path,
        kind: "removed",
        breaking: true,
        before: safeScalar(leftValue),
        after: null,
        note: known
          ? "Field removed; removal is treated as potentially breaking."
          : "Unknown field removed; unknown fields are treated as potentially breaking.",
      });
      continue;
    }

    const before = stableScalar(leftValue);
    const after = stableScalar(rightValue);
    if (before === after) {
      if (!known) {
        // An unknown field cannot be proven non-breaking, even when identical.
        unknownFields.push(path);
        changes.push({
          path,
          kind: "unchanged",
          breaking: true,
          before: safeScalar(leftValue),
          after: safeScalar(rightValue),
          note: "Unknown field present in both versions; treated as potentially breaking.",
        });
      }
      continue;
    }

    if (!known) unknownFields.push(path);
    changes.push({
      path,
      kind: "changed",
      breaking: true,
      before: safeScalar(leftValue),
      after: safeScalar(rightValue),
      note: known
        ? "Known semantic field changed."
        : "Unknown field changed; unknown fields are treated as potentially breaking.",
    });
  }

  return {
    category,
    breaking: changes.some((change) => change.breaking),
    changes,
  };
}

const KNOWN_CATEGORY_FIELDS: Record<PolicyCategory, readonly string[]> = {
  authorization: ["allowedIssuers", "requiredRoles", "verifiers", "delegationAllowed", "audience", "jurisdictions"],
  disclosure: ["revealedFields", "hiddenFields", "redactionLevel", "minimumDisclosure", "predicateOnly", "selectiveDisclosure"],
  expiry: ["validFrom", "validUntil", "maxAgeSeconds", "clockSkewSeconds", "neverExpires"],
  revocation: ["enabled", "revocationList", "statusCheck", "gracePeriodSeconds", "failOpen"],
  contract: ["contractId", "network", "schemaVersion", "proofType", "circuitId"],
  verification: ["algorithm", "hashAlgorithm", "signatureScheme", "requiredChecks", "minConfidence", "offlineVerifiable"],
};

function isKnownCategoryField(category: PolicyCategory, key: string): boolean {
  return KNOWN_CATEGORY_FIELDS[category].includes(key);
}

const TOP_LEVEL_METADATA_KEYS = new Set(["id", "version", "name", "description"]);

/**
 * Compare two policy versions deterministically. Any unknown top-level field,
 * unknown category or unknown semantic field is flagged as breaking.
 */
export function compareProofPolicies(
  left: ProofPolicyDocument,
  right: ProofPolicyDocument,
): PolicyComparisonResult {
  const unknownFields: string[] = [];
  for (const key of Array.from(new Set([...Object.keys(left), ...Object.keys(right)])).sort()) {
    if (TOP_LEVEL_METADATA_KEYS.has(key)) continue;
    if (isPrivateField(key)) {
      const hasLeft = Object.prototype.hasOwnProperty.call(left, key);
      const hasRight = Object.prototype.hasOwnProperty.call(right, key);
      if (hasLeft !== hasRight) unknownFields.push(key);
      continue;
    }
    if ((POLICY_CATEGORIES as readonly string[]).includes(key)) {
      // Unknown keys inside a known category are collected per-category below.
      continue;
    }
    const leftValue = left[key];
    const rightValue = right[key];
    if (key === "semantics" && isPlainObject(leftValue) && isPlainObject(rightValue)) {
      for (const nestedKey of Array.from(new Set([...Object.keys(leftValue), ...Object.keys(rightValue)])).sort()) {
        if ((POLICY_CATEGORIES as readonly string[]).includes(nestedKey)) continue;
        if (isPrivateField(nestedKey)) {
          if (nestedKey in leftValue !== nestedKey in rightValue) {
            unknownFields.push(`semantics.${nestedKey}`);
          }
          continue;
        }
        if (stableScalar(leftValue[nestedKey]) !== stableScalar(rightValue[nestedKey])) {
          unknownFields.push(`semantics.${nestedKey}`);
        }
      }
      continue;
    }
    if (stableScalar(leftValue) !== stableScalar(rightValue)) {
      unknownFields.push(key);
    }
  }

  const categories = POLICY_CATEGORIES.map((category) =>
    compareCategory(category, left, right, unknownFields),
  );

  const knownBreaking = categories.flatMap((category) => category.changes).filter((change) => change.breaking).length;
  return {
    breaking: knownBreaking > 0 || unknownFields.length > 0,
    categories,
    unknownFields,
    privateValuesOmitted: true,
    summary: {
      breakingChanges: knownBreaking,
      totalChanges: categories.reduce((sum, category) => sum + category.changes.length, 0),
      unknownFieldCount: unknownFields.length,
    },
  };
}
