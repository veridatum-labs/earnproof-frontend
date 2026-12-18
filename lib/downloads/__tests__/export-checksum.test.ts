import {
  evaluateExportChecksumRetry,
  parseServerChecksum,
  verifyExportChecksum,
} from "../export-checksum";

// SHA-256("abc") and SHA-256("") — well-known test vectors.
const ABC_DIGEST =
  "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
const EMPTY_DIGEST =
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

function chunksOf(text: string): Uint8Array[] {
  return [...text].map((char) => new TextEncoder().encode(char));
}

describe("export checksum: parsing", () => {
  it("accepts named and bare SHA-256 digests, normalizing case", () => {
    expect(parseServerChecksum(`sha256=${ABC_DIGEST.toUpperCase()}`)).toEqual({
      ok: true,
      algorithm: "sha-256",
      value: ABC_DIGEST,
    });
    expect(parseServerChecksum(`SHA-256:${ABC_DIGEST}`).ok).toBe(true);
    expect(parseServerChecksum(ABC_DIGEST).ok).toBe(true);
  });

  it("fails closed on unsupported algorithms and malformed values", () => {
    expect(parseServerChecksum(`md5=${"a".repeat(32)}`)).toEqual({
      ok: false,
      code: "unsupported-algorithm",
    });
    expect(parseServerChecksum("sha256=not-hex")).toEqual({
      ok: false,
      code: "invalid-checksum",
    });
    expect(parseServerChecksum("")).toEqual({ ok: false, code: "invalid-checksum" });
    expect(parseServerChecksum(null)).toEqual({ ok: false, code: "invalid-checksum" });
  });
});

describe("export checksum: verification", () => {
  it("verifies matching bytes and reports monotonic progress", async () => {
    const percents: (number | null)[] = [];
    const result = await verifyExportChecksum(chunksOf("abc"), {
      serverChecksum: `sha256=${ABC_DIGEST}`,
      totalBytes: 3,
      onProgress: (progress) => percents.push(progress.percent),
    });
    expect(result).toEqual({ status: "verified", digest: ABC_DIGEST, receivedBytes: 3 });
    expect(percents).toEqual([33, 66, 100]);
  });

  it("verifies an empty export at the zero boundary", async () => {
    const result = await verifyExportChecksum([], {
      serverChecksum: EMPTY_DIGEST,
      totalBytes: 0,
    });
    expect(result.status).toBe("verified");
  });

  it("blocks success on mismatch", async () => {
    const result = await verifyExportChecksum(chunksOf("abd"), {
      serverChecksum: ABC_DIGEST,
    });
    expect(result.status).toBe("mismatch");
    if (result.status === "mismatch") {
      expect(result.expectedDigest).toBe(ABC_DIGEST);
      expect(result.digest).not.toBe(ABC_DIGEST);
    }
  });

  it("accepts exactly the byte bound and rejects one byte over", async () => {
    const atBound = await verifyExportChecksum(chunksOf("abc"), {
      serverChecksum: ABC_DIGEST,
      maxBytes: 3,
    });
    expect(atBound.status).toBe("verified");
    const overBound = await verifyExportChecksum(chunksOf("abcd"), {
      serverChecksum: ABC_DIGEST,
      maxBytes: 3,
    });
    expect(overBound).toEqual({ status: "too-large", receivedBytes: 4, maxBytes: 3 });
  });

  it("stops when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const result = await verifyExportChecksum(chunksOf("abc"), {
      serverChecksum: ABC_DIGEST,
      signal: controller.signal,
    });
    expect(result.status).toBe("aborted");
  });

  it("does not consume bytes for an unusable checksum", async () => {
    let consumed = false;
    async function* source() {
      consumed = true;
      yield new TextEncoder().encode("abc");
    }
    const result = await verifyExportChecksum(source(), {
      serverChecksum: "sha256=nope",
    });
    expect(result.status).toBe("invalid-checksum");
    expect(consumed).toBe(false);
  });
});

describe("export checksum: retry eligibility", () => {
  it("allows retry after mismatch below the cap, not at the cap", () => {
    const mismatch = {
      status: "mismatch" as const,
      digest: EMPTY_DIGEST,
      expectedDigest: ABC_DIGEST,
      receivedBytes: 3,
    };
    expect(evaluateExportChecksumRetry(mismatch, 1).retryable).toBe(true);
    expect(evaluateExportChecksumRetry(mismatch, 2).retryable).toBe(true);
    expect(evaluateExportChecksumRetry(mismatch, 3)).toEqual({
      retryable: false,
      code: "retry-exhausted",
    });
  });

  it("never retries a verified or browser-unsupported result", () => {
    expect(
      evaluateExportChecksumRetry(
        { status: "verified", digest: ABC_DIGEST, receivedBytes: 3 },
        1,
      ).code,
    ).toBe("already-verified");
    expect(evaluateExportChecksumRetry({ status: "browser-unsupported" }, 1).code).toBe(
      "browser-unsupported",
    );
  });
});
