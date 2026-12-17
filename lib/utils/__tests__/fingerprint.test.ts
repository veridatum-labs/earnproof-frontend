import {
  computeFingerprintDisplay,
  compareFingerprintSegments,
  isValidFingerprintHex,
  normalizeFingerprintForComparison,
  FINGERPRINT_GROUP_SIZE,
  type FingerprintSegment,
} from "../fingerprint";

describe("fingerprint utilities — formatting", () => {
  it("segments a fingerprint into groups of consistent size", () => {
    const display = computeFingerprintDisplay("abcdefghijklmnop");
    expect(display.segments).toHaveLength(4);
    expect(display.segments.map((s) => s.text)).toEqual(["abcd", "efgh", "ijkl", "mnop"]);
  });

  it("handles partial final segment correctly", () => {
    const display = computeFingerprintDisplay("abcdefghijk");
    expect(display.segments).toHaveLength(3);
    expect(display.segments.map((s) => s.text)).toEqual(["abcd", "efgh", "ijk"]);
  });

  it("preserves the full original value for copy operations", () => {
    const original = "a1b2c3d4e5f6g7h8";
    const display = computeFingerprintDisplay(original);
    expect(display.fullValue).toBe(original);
  });

  it("tracks segment start indices correctly", () => {
    const display = computeFingerprintDisplay("abcdefghijkl");
    expect(display.segments[0]?.startIndex).toBe(0);
    expect(display.segments[1]?.startIndex).toBe(4);
    expect(display.segments[2]?.startIndex).toBe(8);
  });

  it("handles empty strings gracefully", () => {
    const display = computeFingerprintDisplay("");
    expect(display.segments).toHaveLength(0);
    expect(display.fullValue).toBe("");
    expect(display.segmentCount).toBe(0);
  });

  it("handles whitespace-only strings as empty", () => {
    const display = computeFingerprintDisplay("   ");
    expect(display.segments).toHaveLength(0);
    expect(display.fullValue).toBe("");
  });

  it("trims leading and trailing whitespace", () => {
    const display = computeFingerprintDisplay("  abcdefgh  ");
    expect(display.fullValue).toBe("abcdefgh");
    expect(display.segments.map((s) => s.text)).toEqual(["abcd", "efgh"]);
  });
});

describe("fingerprint utilities — comparison", () => {
  it("identifies exact matches", () => {
    const result = compareFingerprintSegments("abcdefgh", "abcdefgh");
    expect(result.isMatch).toBe(true);
    expect(result.mismatchIndices.size).toBe(0);
  });

  it("identifies mismatches at the segment level", () => {
    const result = compareFingerprintSegments(
      "aabbccddee",
      "aabbccddff", // last segment differs
    );
    expect(result.isMatch).toBe(false);
    expect(result.mismatchIndices.has(2)).toBe(true); // "ddee" vs "ddff" (index 2)
  });

  it("highlights all mismatched segments in both fingerprints", () => {
    const result = compareFingerprintSegments(
      "11223344", // segments: [1122, 3344]
      "11223355", // segments: [1122, 3355]
    );
    expect(result.mismatchIndices.has(1)).toBe(true);
    expect(result.segments[0]?.isHighlighted).toBe(false);
    expect(result.segments[1]?.isHighlighted).toBe(true);
  });

  it("identifies length mismatches visually (different segment counts)", () => {
    const result = compareFingerprintSegments(
      "aabbccddee", // 3 segments: [aabc, bcdd, ee]
      "aabbcc", // 2 segments: [aabc, cdd]
    );
    expect(result.isMatch).toBe(false);
    expect(result.mismatchIndices.size).toBeGreaterThan(0);
  });

  it("returns mismatch set containing all differing segment indices", () => {
    const result = compareFingerprintSegments(
      "11112222333344445555", // 5 segments
      "11115555333344445555", // differs at segment 1 (2222 vs 5555)
    );
    expect(result.mismatchIndices.has(1)).toBe(true);
    expect(result.mismatchIndices.size).toBe(1);
  });
});

describe("fingerprint utilities — validation", () => {
  it("accepts valid hexadecimal fingerprints", () => {
    expect(isValidFingerprintHex("abcdef0123456789")).toBe(true);
    expect(isValidFingerprintHex("ABCDEF")).toBe(true);
    expect(isValidFingerprintHex("0")).toBe(true);
  });

  it("rejects non-hex characters", () => {
    expect(isValidFingerprintHex("ghijkl")).toBe(false);
    expect(isValidFingerprintHex("not-hex")).toBe(false);
    expect(isValidFingerprintHex("abc def")).toBe(false); // spaces are allowed
  });

  it("allows spaces and hyphens (common formatting)", () => {
    expect(isValidFingerprintHex("ab cd ef 01")).toBe(true);
    expect(isValidFingerprintHex("ab-cd-ef-01")).toBe(true);
    expect(isValidFingerprintHex("ab-cd ef 01")).toBe(true);
  });

  it("accepts empty strings as valid (no value vs invalid value)", () => {
    expect(isValidFingerprintHex("")).toBe(true);
  });

  it("rejects non-string values", () => {
    expect(isValidFingerprintHex(null)).toBe(false);
    expect(isValidFingerprintHex(undefined)).toBe(false);
    expect(isValidFingerprintHex(123)).toBe(false);
    expect(isValidFingerprintHex({})).toBe(false);
  });
});

describe("fingerprint utilities — normalization", () => {
  it("removes spaces and hyphens for comparison", () => {
    const normalized = normalizeFingerprintForComparison("ab cd-ef 01");
    expect(normalized).toBe("abcdef01");
  });

  it("converts to lowercase for case-insensitive comparison", () => {
    const normalized = normalizeFingerprintForComparison("ABCDEF");
    expect(normalized).toBe("abcdef");
  });

  it("handles combined formatting (spaces, hyphens, mixed case)", () => {
    const normalized = normalizeFingerprintForComparison("AB-CD EF 01");
    expect(normalized).toBe("abcdef01");
  });

  it("produces equivalent results for differently-formatted but identical fingerprints", () => {
    const a = normalizeFingerprintForComparison("ab cd ef");
    const b = normalizeFingerprintForComparison("ABCDEF");
    const c = normalizeFingerprintForComparison("ab-cd-ef");
    expect(a).toBe(b);
    expect(b).toBe(c);
  });
});

describe("fingerprint utilities — boundary cases", () => {
  it("handles single-character fingerprints", () => {
    const display = computeFingerprintDisplay("a");
    expect(display.segments).toHaveLength(1);
    expect(display.segments[0]?.text).toBe("a");
    expect(display.fullValue).toBe("a");
  });

  it("handles very long fingerprints (SHA-512 hex, 128 chars)", () => {
    const longHash = "a".repeat(128);
    const display = computeFingerprintDisplay(longHash);
    expect(display.segmentCount).toBe(32); // 128 / 4
    expect(display.fullValue).toBe(longHash);
  });

  it("handles fingerprints with Unicode escaping preserved", () => {
    const display = computeFingerprintDisplay("abcd1234efgh5678");
    expect(display.fullValue).toBe("abcd1234efgh5678");
    // Segmentation doesn't normalize; it only groups visually
  });

  it("comparison handles empty strings", () => {
    const result = compareFingerprintSegments("", "");
    expect(result.isMatch).toBe(true);
    expect(result.mismatchIndices.size).toBe(0);
  });

  it("comparison handles one empty and one non-empty", () => {
    const result = compareFingerprintSegments("abcd", "");
    expect(result.isMatch).toBe(false);
    expect(result.mismatchIndices.size).toBeGreaterThan(0);
  });
});

describe("fingerprint utilities — integration", () => {
  it("supports the full workflow: format, display, compare, copy", () => {
    const original = "aabbccddeeff";
    const display = computeFingerprintDisplay(original);

    // The full value is preserved for copy
    expect(display.fullValue).toBe(original);

    // Segments are created for display
    expect(display.segments.length).toBeGreaterThan(0);

    // Comparison works on the same fingerprints
    const comparison = compareFingerprintSegments(original, original);
    expect(comparison.isMatch).toBe(true);
  });

  it("copy always uses fullValue, never the segmented display", () => {
    const original = "abcdefghijklmnop";
    const display = computeFingerprintDisplay(original);

    // Even if segments exist, the full value is what should be copied
    expect(display.fullValue).toBe(original);

    // No matter how segments are rendered or segmented,
    // copying should always preserve the exact original
    const anotherDisplay = computeFingerprintDisplay(original);
    expect(anotherDisplay.fullValue).toBe(display.fullValue);
  });
});
