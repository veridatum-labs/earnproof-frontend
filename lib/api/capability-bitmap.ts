/**
 * Contract capability bitmap compatibility (#396).
 * =================================================
 *
 * Decodes versioned capability bitmaps from deployed contracts. Each bit
 * position represents a specific capability exposed by the contract. The
 * client uses bitmap compatibility checks to determine whether the deployed
 * contract supports required features before gating actions or routes.
 *
 * IMPORTANT — this is a UX/readiness layer, not a security boundary:
 * - Bitmap values are attacker-controlled (can be edited in devtools).
 * - Every sensitive operation is enforced server-side regardless.
 * - The bitmap exists to avoid showing UI for unsupported contract capabilities.
 * - Unknown bits (new capabilities the frontend doesn't recognize) fail closed.
 *
 * Fail-closed contract:
 * - Unknown or missing required capabilities are treated as unavailable.
 * - Safe read-only access is preserved even when capabilities are gated.
 * - Bitmap parsing is strict: malformed values treated as unsupported.
 */

/**
 * Bit positions for each contract capability. Assigned sequentially as new
 * capabilities are added to the contract. Never reuse a position — only add
 * new capabilities at higher positions.
 *
 * Example contract evolution:
 * - v1: bits 0-2 defined (read, write, approve)
 * - v2: bits 0-4 defined (read, write, approve, delegate, revoke)
 * - v3: bits 0-5 defined (previous + archive)
 *
 * When gating on a capability, check the specific bit and also verify that
 * all unknown bits (positions beyond what this frontend version knows about)
 * are either unset or handled safely.
 */
export const CAPABILITY_BIT_POSITIONS = {
  /** Bit 0: Read access to contract state and data. */
  READ: 0,
  /** Bit 1: Write/mutation access to contract state. */
  WRITE: 1,
  /** Bit 2: Approval and signing capabilities. */
  APPROVE: 2,
  /** Bit 3: Delegation and proxy authority management. */
  DELEGATE: 3,
  /** Bit 4: Revocation and capability cancellation. */
  REVOKE: 4,
  /** Bit 5: Archive and data retention management. */
  ARCHIVE: 5,
} as const;

export type CapabilityBitName = keyof typeof CAPABILITY_BIT_POSITIONS;

/**
 * The highest bit position this frontend version understands. Used to detect
 * and handle unknown capabilities in bitmaps from newer contract versions.
 * Increment this when adding new bit positions above.
 */
export const MAX_KNOWN_CAPABILITY_BIT = 5;

/**
 * Type representing a capability bitmap (a 64-bit unsigned integer encoded as
 * a hex string, decimal string, or BigInt).
 */
export type CapabilityBitmap = string | number | bigint;

/**
 * Parses a capability bitmap from various formats (hex "0x1a", decimal "26",
 * or BigInt). Returns `null` if the input cannot be parsed as a valid bitmap.
 *
 * Valid formats:
 * - Hex: "0x1a", "0x1A" (case-insensitive, with optional 0x prefix)
 * - Decimal: "26", "1024"
 * - BigInt: 26n, 1024n
 * - Number: 26, 1024 (not recommended for large values, use string or BigInt)
 *
 * Rejects:
 * - Non-numeric strings
 * - Negative numbers
 * - Numbers exceeding 64-bit capacity
 * - Malformed hex strings
 */
export function parseBitmap(value: CapabilityBitmap): bigint | null {
  try {
    let bitmap: bigint;

    if (typeof value === "bigint") {
      bitmap = value;
    } else if (typeof value === "number") {
      if (!Number.isInteger(value) || value < 0 || value > Number.MAX_SAFE_INTEGER) {
        return null;
      }
      bitmap = BigInt(value);
    } else if (typeof value === "string") {
      const trimmed = value.trim();

      // Try hex format (0x prefix optional)
      if (trimmed.toLowerCase().startsWith("0x")) {
        try {
          bitmap = BigInt(trimmed);
        } catch {
          return null;
        }
      } else {
        // Try decimal format
        try {
          bitmap = BigInt(trimmed);
        } catch {
          return null;
        }
      }
    } else {
      return null;
    }

    // Validate bitmap fits within 64-bit range
    if (bitmap < 0n || bitmap > 0xffffffffffffffffn) {
      return null;
    }

    return bitmap;
  } catch {
    return null;
  }
}

/**
 * Checks if a specific bit is set in the bitmap. Returns `false` for invalid
 * bitmaps or bit positions outside the 64-bit range.
 */
export function isBitSet(bitmap: CapabilityBitmap, bitPosition: number): boolean {
  const parsed = parseBitmap(bitmap);
  if (parsed === null) {
    return false;
  }

  if (!Number.isInteger(bitPosition) || bitPosition < 0 || bitPosition > 63) {
    return false;
  }

  const bit = BigInt(bitPosition);
  return (parsed & (1n << bit)) !== 0n;
}

/**
 * Returns a list of all bit positions set to 1 in the bitmap, in ascending
 * order. Returns an empty array for invalid bitmaps.
 */
export function getBitPositions(bitmap: CapabilityBitmap): number[] {
  const parsed = parseBitmap(bitmap);
  if (parsed === null) {
    return [];
  }

  const positions: number[] = [];
  for (let bit = 0; bit <= 63; bit++) {
    if ((parsed & (1n << BigInt(bit))) !== 0n) {
      positions.push(bit);
    }
  }
  return positions;
}

/**
 * Checks if a specific capability is enabled in the bitmap. Returns `false`
 * for invalid bitmaps or unrecognized capability names.
 */
export function hasCapability(bitmap: CapabilityBitmap, capability: CapabilityBitName): boolean {
  const bitPosition = CAPABILITY_BIT_POSITIONS[capability];
  if (bitPosition === undefined) {
    return false;
  }
  return isBitSet(bitmap, bitPosition);
}

/**
 * Checks if the bitmap contains any unknown bits (positions beyond
 * MAX_KNOWN_CAPABILITY_BIT). Returns `true` if unknown bits are found,
 * `false` if the bitmap is entirely known or invalid.
 *
 * Used to implement fail-closed behavior: when an unknown bit is detected,
 * the gating decision may be deferred or the action blocked until the
 * frontend is updated to understand the new capability.
 */
export function hasUnknownBits(bitmap: CapabilityBitmap): boolean {
  const parsed = parseBitmap(bitmap);
  if (parsed === null) {
    return false;
  }

  for (let bit = MAX_KNOWN_CAPABILITY_BIT + 1; bit <= 63; bit++) {
    if ((parsed & (1n << BigInt(bit))) !== 0n) {
      return true;
    }
  }

  return false;
}

/**
 * Returns a list of unknown bit positions (beyond MAX_KNOWN_CAPABILITY_BIT)
 * that are set to 1 in the bitmap. Used for diagnostics and logging.
 */
export function getUnknownBitPositions(bitmap: CapabilityBitmap): number[] {
  const parsed = parseBitmap(bitmap);
  if (parsed === null) {
    return [];
  }

  const unknownBits: number[] = [];
  for (let bit = MAX_KNOWN_CAPABILITY_BIT + 1; bit <= 63; bit++) {
    if ((parsed & (1n << BigInt(bit))) !== 0n) {
      unknownBits.push(bit);
    }
  }
  return unknownBits;
}

/**
 * Checks if the bitmap satisfies a set of required capabilities. All
 * required capabilities must be enabled for this to return `true`.
 * Returns `false` if the bitmap is invalid or any required capability is missing.
 *
 * Example:
 * ```
 * const bitmap = 0b111; // READ, WRITE, APPROVE all set
 * hasRequiredCapabilities(bitmap, ['READ', 'WRITE']); // true
 * hasRequiredCapabilities(bitmap, ['READ', 'DELEGATE']); // false (DELEGATE not set)
 * ```
 */
export function hasRequiredCapabilities(
  bitmap: CapabilityBitmap,
  required: CapabilityBitName[]
): boolean {
  if (required.length === 0) {
    // No requirements to check
    return true;
  }

  const parsed = parseBitmap(bitmap);
  if (parsed === null) {
    return false;
  }

  for (const capability of required) {
    const bitPosition = CAPABILITY_BIT_POSITIONS[capability];
    if (bitPosition === undefined) {
      return false;
    }
    if ((parsed & (1n << BigInt(bitPosition))) === 0n) {
      return false;
    }
  }

  return true;
}

/**
 * Builds a bitmap from a list of capability names. Used for testing and
 * constructing expected bitmap values.
 *
 * Example:
 * ```
 * const bitmap = buildBitmap(['READ', 'WRITE']); // 0b011 = 3
 * ```
 */
export function buildBitmap(capabilities: CapabilityBitName[]): bigint {
  let bitmap = 0n;
  for (const capability of capabilities) {
    const bitPosition = CAPABILITY_BIT_POSITIONS[capability];
    if (bitPosition !== undefined) {
      bitmap |= 1n << BigInt(bitPosition);
    }
  }
  return bitmap;
}

/**
 * Returns a human-readable description of which capabilities are enabled in
 * the bitmap. Includes both known and unknown capabilities.
 *
 * Example:
 * ```
 * describeBitmap(0b111); // "READ, WRITE, APPROVE"
 * describeBitmap("0x1a"); // "READ, WRITE, DELEGATE (bit 3)"
 * ```
 */
export function describeBitmap(bitmap: CapabilityBitmap): string {
  const positions = getBitPositions(bitmap);
  if (positions.length === 0) {
    return "(no capabilities)";
  }

  const descriptions: string[] = [];
  const knownCapabilities = Object.entries(CAPABILITY_BIT_POSITIONS);

  for (const bit of positions) {
    const known = knownCapabilities.find(([, pos]) => pos === bit);
    if (known) {
      descriptions.push(known[0]);
    } else {
      descriptions.push(`UNKNOWN_BIT_${bit}`);
    }
  }

  return descriptions.join(", ");
}

/**
 * Validation result for a bitmap compatibility check.
 */
export type BitmapCompatibilityCheckResult = {
  /** Whether the bitmap is valid and parseable. */
  isValid: boolean;
  /** Whether all required capabilities are present. */
  meetsRequirements: boolean;
  /** Whether the bitmap contains unknown bits. */
  hasUnknownBits: boolean;
  /** Unknown bit positions, if any. */
  unknownBitPositions: number[];
  /** Human-readable reason if compatibility check fails. */
  failureReason?: string;
};

/**
 * Comprehensive compatibility check: validates the bitmap format, checks for
 * required capabilities, and detects unknown bits. Used for route-level
 * gating and detailed error reporting.
 *
 * Returns a result object that callers can inspect for specific compatibility issues.
 */
export function checkBitmapCompatibility(
  bitmap: CapabilityBitmap,
  required: CapabilityBitName[] = []
): BitmapCompatibilityCheckResult {
  const parsed = parseBitmap(bitmap);
  const unknownPositions = getUnknownBitPositions(bitmap);

  if (parsed === null) {
    return {
      isValid: false,
      meetsRequirements: false,
      hasUnknownBits: false,
      unknownBitPositions: [],
      failureReason: "Bitmap is not a valid number format (expected hex, decimal, BigInt, or number).",
    };
  }

  const meetsRequirements = hasRequiredCapabilities(bitmap, required);

  if (!meetsRequirements) {
    const missing = required.filter(cap => !hasCapability(bitmap, cap));
    return {
      isValid: true,
      meetsRequirements: false,
      hasUnknownBits: unknownPositions.length > 0,
      unknownBitPositions: unknownPositions,
      failureReason: `Missing required capabilities: ${missing.join(", ")}`,
    };
  }

  if (unknownPositions.length > 0) {
    return {
      isValid: true,
      meetsRequirements: true,
      hasUnknownBits: true,
      unknownBitPositions: unknownPositions,
      failureReason: `Unknown capability bits detected at positions: ${unknownPositions.join(", ")}. This frontend may need an update.`,
    };
  }

  return {
    isValid: true,
    meetsRequirements: true,
    hasUnknownBits: false,
    unknownBitPositions: [],
  };
}
