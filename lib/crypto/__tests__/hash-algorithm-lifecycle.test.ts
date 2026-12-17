import {
  HASH_ALGORITHM_REGISTRY,
  ALGORITHM_MIGRATION_GUIDANCE,
  extractAlgorithmId,
  classifyAlgorithmLifecycle,
  isCompatibleAlgorithm,
  getWarningLevel,
  analyzeHashAlgorithm,
  analyzeProofHashes,
  type AlgorithmLifecycleStage,
  type WarningLevel,
} from "../hash-algorithm-lifecycle";

describe("Hash Algorithm Lifecycle", () => {
  describe("extractAlgorithmId", () => {
    it("extracts algorithm from properly formatted hash", () => {
      expect(extractAlgorithmId("sha256:abc123")).toBe("sha256");
      expect(extractAlgorithmId("hmac-sha256:def456")).toBe("hmac-sha256");
      expect(extractAlgorithmId("blake3:xyz789")).toBe("blake3");
    });

    it("normalizes to lowercase", () => {
      expect(extractAlgorithmId("SHA256:abc123")).toBe("sha256");
      expect(extractAlgorithmId("HMAC-SHA256:def456")).toBe("hmac-sha256");
      expect(extractAlgorithmId("Blake3:xyz789")).toBe("blake3");
    });

    it("returns null for malformed hashes", () => {
      expect(extractAlgorithmId("abc123")).toBeNull();
      expect(extractAlgorithmId("")).toBeNull();
      expect(extractAlgorithmId(null)).toBeNull();
      expect(extractAlgorithmId(undefined)).toBeNull();
    });

    it("handles edge cases", () => {
      expect(extractAlgorithmId("sha256:")).toBe("sha256");
      expect(extractAlgorithmId("md5:00000000")).toBe("md5");
      expect(extractAlgorithmId("unknown-algo:hash")).toBe("unknown-algo");
    });
  });

  describe("classifyAlgorithmLifecycle", () => {
    it("classifies stable algorithms", () => {
      expect(classifyAlgorithmLifecycle("sha256")).toBe("stable");
      expect(classifyAlgorithmLifecycle("hmac-sha256")).toBe("stable");
    });

    it("classifies pending algorithms", () => {
      expect(classifyAlgorithmLifecycle("blake3")).toBe("pending");
    });

    it("classifies deprecated algorithms", () => {
      expect(classifyAlgorithmLifecycle("sha1")).toBe("deprecated");
    });

    it("classifies unsupported algorithms", () => {
      expect(classifyAlgorithmLifecycle("md5")).toBe("unsupported");
      expect(classifyAlgorithmLifecycle("unknown-algo")).toBe("unsupported");
    });

    it("is case-insensitive", () => {
      expect(classifyAlgorithmLifecycle("SHA256")).toBe("stable");
      expect(classifyAlgorithmLifecycle("BLAKE3")).toBe("pending");
      expect(classifyAlgorithmLifecycle("MD5")).toBe("unsupported");
    });

    it("handles null/undefined by returning unsupported", () => {
      expect(classifyAlgorithmLifecycle(null)).toBe("unsupported");
      expect(classifyAlgorithmLifecycle(undefined)).toBe("unsupported");
      expect(classifyAlgorithmLifecycle("")).toBe("unsupported");
    });

    it("is deterministic", () => {
      const algo = "sha256";
      expect(classifyAlgorithmLifecycle(algo)).toBe(classifyAlgorithmLifecycle(algo));
    });

    it("is bounded (always returns a valid stage)", () => {
      const result = classifyAlgorithmLifecycle("some-random-algorithm");
      expect(["pending", "stable", "deprecated", "unsupported"]).toContain(result);
    });
  });

  describe("isCompatibleAlgorithm", () => {
    it("returns true for stable algorithms", () => {
      expect(isCompatibleAlgorithm("stable")).toBe(true);
    });

    it("returns true for deprecated algorithms (backward compat)", () => {
      expect(isCompatibleAlgorithm("deprecated")).toBe(true);
    });

    it("returns true for pending algorithms", () => {
      expect(isCompatibleAlgorithm("pending")).toBe(true);
    });

    it("returns false for unsupported algorithms", () => {
      expect(isCompatibleAlgorithm("unsupported")).toBe(false);
    });
  });

  describe("getWarningLevel", () => {
    it("returns critical for unsupported", () => {
      expect(getWarningLevel("unsupported")).toBe("critical");
    });

    it("returns warning for deprecated", () => {
      expect(getWarningLevel("deprecated")).toBe("warning");
    });

    it("returns warning for pending", () => {
      expect(getWarningLevel("pending")).toBe("warning");
    });

    it("returns info for stable", () => {
      expect(getWarningLevel("stable")).toBe("info");
    });

    it("is deterministic", () => {
      expect(getWarningLevel("stable")).toBe(getWarningLevel("stable"));
    });
  });

  describe("analyzeHashAlgorithm", () => {
    it("analyzes stable hash", () => {
      const result = analyzeHashAlgorithm("sha256:fixture-hash-abc");
      expect(result).toEqual({
        algorithmId: "sha256",
        stage: "stable",
        isCompatible: true,
        warningLevel: "info",
        guidance: ALGORITHM_MIGRATION_GUIDANCE["stable"],
      });
    });

    it("analyzes deprecated hash", () => {
      const result = analyzeHashAlgorithm("sha1:old-hash-def");
      expect(result).toEqual({
        algorithmId: "sha1",
        stage: "deprecated",
        isCompatible: true,
        warningLevel: "warning",
        guidance: ALGORITHM_MIGRATION_GUIDANCE["deprecated"],
      });
    });

    it("analyzes unsupported hash", () => {
      const result = analyzeHashAlgorithm("md5:broken-hash-123");
      expect(result).toEqual({
        algorithmId: "md5",
        stage: "unsupported",
        isCompatible: false,
        warningLevel: "critical",
        guidance: ALGORITHM_MIGRATION_GUIDANCE["unsupported"],
      });
    });

    it("analyzes pending hash", () => {
      const result = analyzeHashAlgorithm("blake3:future-hash-xyz");
      expect(result).toEqual({
        algorithmId: "blake3",
        stage: "pending",
        isCompatible: true,
        warningLevel: "warning",
        guidance: ALGORITHM_MIGRATION_GUIDANCE["pending"],
      });
    });

    it("handles null hash", () => {
      const result = analyzeHashAlgorithm(null);
      expect(result).toEqual({
        algorithmId: null,
        stage: "unsupported",
        isCompatible: false,
        warningLevel: "critical",
        guidance: ALGORITHM_MIGRATION_GUIDANCE["unsupported"],
      });
    });

    it("preserves original algorithm identifier", () => {
      const result1 = analyzeHashAlgorithm("SHA256:hash");
      expect(result1.algorithmId).toBe("sha256");

      const result2 = analyzeHashAlgorithm("HMAC-SHA256:sig");
      expect(result2.algorithmId).toBe("hmac-sha256");
    });
  });

  describe("analyzeProofHashes", () => {
    it("analyzes both credential and signature hashes", () => {
      const result = analyzeProofHashes(
        "sha256:cred-hash-abc",
        "hmac-sha256:sig-hash-def"
      );

      expect(result.credentialHash.algorithmId).toBe("sha256");
      expect(result.credentialHash.stage).toBe("stable");
      expect(result.signature.algorithmId).toBe("hmac-sha256");
      expect(result.signature.stage).toBe("stable");
      expect(result.allCompatible).toBe(true);
      expect(result.overallWarningLevel).toBe("info");
    });

    it("detects mixed compatibility", () => {
      const result = analyzeProofHashes(
        "sha256:cred-hash",
        "md5:sig-hash"
      );

      expect(result.credentialHash.isCompatible).toBe(true);
      expect(result.signature.isCompatible).toBe(false);
      expect(result.allCompatible).toBe(false);
    });

    it("escalates warning level to most severe", () => {
      // Info + Warning = Warning
      const result1 = analyzeProofHashes(
        "sha256:cred-hash",
        "sha1:sig-hash"
      );
      expect(result1.overallWarningLevel).toBe("warning");

      // Warning + Critical = Critical
      const result2 = analyzeProofHashes(
        "blake3:cred-hash",
        "md5:sig-hash"
      );
      expect(result2.overallWarningLevel).toBe("critical");

      // Critical + Critical = Critical
      const result3 = analyzeProofHashes(
        "md5:cred-hash",
        "unknown:sig-hash"
      );
      expect(result3.overallWarningLevel).toBe("critical");
    });

    it("handles null hashes", () => {
      const result = analyzeProofHashes(null, null);
      expect(result.credentialHash.isCompatible).toBe(false);
      expect(result.signature.isCompatible).toBe(false);
      expect(result.allCompatible).toBe(false);
      expect(result.overallWarningLevel).toBe("critical");
    });

    it("handles mixed null and valid hashes", () => {
      const result = analyzeProofHashes("sha256:cred-hash", null);
      expect(result.credentialHash.isCompatible).toBe(true);
      expect(result.signature.isCompatible).toBe(false);
      expect(result.allCompatible).toBe(false);
    });

    it("preserves original algorithm identifiers", () => {
      const result = analyzeProofHashes(
        "SHA256:cred-hash",
        "HMAC-SHA256:sig-hash"
      );
      expect(result.credentialHash.algorithmId).toBe("sha256");
      expect(result.signature.algorithmId).toBe("hmac-sha256");
    });
  });

  describe("HASH_ALGORITHM_REGISTRY", () => {
    it("contains stable algorithms", () => {
      expect(HASH_ALGORITHM_REGISTRY["sha256"]).toBe("stable");
      expect(HASH_ALGORITHM_REGISTRY["hmac-sha256"]).toBe("stable");
    });

    it("contains pending algorithms", () => {
      expect(HASH_ALGORITHM_REGISTRY["blake3"]).toBe("pending");
    });

    it("contains deprecated algorithms", () => {
      expect(HASH_ALGORITHM_REGISTRY["sha1"]).toBe("deprecated");
    });

    it("contains unsupported algorithms", () => {
      expect(HASH_ALGORITHM_REGISTRY["md5"]).toBe("unsupported");
    });

    it("is deterministic (same values on each access)", () => {
      const algo = "sha256";
      expect(HASH_ALGORITHM_REGISTRY[algo]).toBe(
        HASH_ALGORITHM_REGISTRY[algo]
      );
    });
  });

  describe("ALGORITHM_MIGRATION_GUIDANCE", () => {
    it("contains guidance for all lifecycle stages", () => {
      expect(ALGORITHM_MIGRATION_GUIDANCE["pending"]).toBeTruthy();
      expect(ALGORITHM_MIGRATION_GUIDANCE["stable"]).toBeTruthy();
      expect(ALGORITHM_MIGRATION_GUIDANCE["deprecated"]).toBeTruthy();
      expect(ALGORITHM_MIGRATION_GUIDANCE["unsupported"]).toBeTruthy();
    });

    it("guidance messages are helpful and non-empty", () => {
      Object.values(ALGORITHM_MIGRATION_GUIDANCE).forEach((msg) => {
        expect(msg).toBeTruthy();
        expect(msg.length).toBeGreaterThan(10);
      });
    });
  });

  describe("Determinism and Boundedness", () => {
    it("extractAlgorithmId is deterministic", () => {
      const input = "sha256:abc123";
      const result1 = extractAlgorithmId(input);
      const result2 = extractAlgorithmId(input);
      expect(result1).toBe(result2);
    });

    it("classifyAlgorithmLifecycle is bounded", () => {
      const validStages: AlgorithmLifecycleStage[] = [
        "pending",
        "stable",
        "deprecated",
        "unsupported",
      ];

      for (let i = 0; i < 100; i++) {
        const randomAlgo = `algo-${i}`;
        const result = classifyAlgorithmLifecycle(randomAlgo);
        expect(validStages).toContain(result);
      }
    });

    it("analyzeProofHashes is deterministic", () => {
      const credHash = "sha256:cred";
      const sigHash = "hmac-sha256:sig";

      const result1 = analyzeProofHashes(credHash, sigHash);
      const result2 = analyzeProofHashes(credHash, sigHash);

      expect(result1).toEqual(result2);
    });
  });

  describe("Authorization and Privacy", () => {
    it("never discloses hash values in analysis", () => {
      const result = analyzeHashAlgorithm("sha256:secret-hash-value");
      expect(JSON.stringify(result)).not.toContain("secret-hash-value");
    });

    it("only exposes algorithm identifier, not full hash", () => {
      const result = analyzeHashAlgorithm("sha256:confidential-hash");
      expect(result.algorithmId).toBe("sha256");
      expect(Object.values(result).join("")).not.toContain("confidential");
    });
  });
});
