/**
 * Proof batch import validation report.
 *
 * A bounded batch is parsed and validated entirely locally. Row-level
 * schema, duplicate, authorization, amount, and policy findings are
 * reported before anything is uploaded: private rows are only released
 * through buildUploadPayload after explicit confirmation of the exact
 * report digest, and a malformed file produces a fatal finding with no
 * rows, so it can never trigger partial mutation.
 */

export type ProofBatchRow = {
  proofId: string;
  issuerId: string;
  amount: string;
  asset: string;
  expiresAt: string;
};

export type ProofBatchPolicy = {
  /** Issuers the actor is authorized to import for. */
  authorizedIssuerIds: string[];
  allowedAssets: string[];
  /** Maximum amount per row, as a decimal string. */
  maxAmount: string;
  maxRows: number;
  maxBytes: number;
};

export const DEFAULT_PROOF_BATCH_POLICY: Omit<
  ProofBatchPolicy,
  "authorizedIssuerIds" | "allowedAssets"
> = {
  maxAmount: "1000000",
  maxRows: 500,
  maxBytes: 1024 * 1024,
};

export type ProofBatchFindingCode =
  | "malformed-file"
  | "file-too-large"
  | "too-many-rows"
  | "empty-batch"
  | "missing-field"
  | "duplicate-proof"
  | "unauthorized-issuer"
  | "invalid-amount"
  | "amount-over-policy"
  | "asset-not-allowed"
  | "expired-proof";

export type ProofBatchFinding = {
  /** 1-based data row number, or null for file-level findings. */
  row: number | null;
  code: ProofBatchFindingCode;
  message: string;
};

export type ProofBatchReport = {
  rows: ProofBatchRow[];
  findings: ProofBatchFinding[];
  validRowCount: number;
  /** True only when there are no findings at all. */
  canUpload: boolean;
  /** Digest binding confirmation to this exact validated batch. */
  digest: string;
};

const FIELDS = ["proofId", "issuerId", "amount", "asset", "expiresAt"] as const;

function digestOf(rows: ProofBatchRow[]): string {
  // FNV-1a over the canonical row serialization; binds confirmation to
  // the exact batch that was validated, not a security signature.
  let hash = 0x811c9dc5;
  const text = rows
    .map((row) => FIELDS.map((field) => row[field]).join("\u0001"))
    .join("\u0002");
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

function parseCsv(text: string): Record<string, string>[] | null {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
  if (lines.length === 0) return null;
  const header = lines[0].split(",").map((cell) => cell.trim());
  if (!FIELDS.every((field) => header.includes(field))) return null;
  return lines.slice(1).map((line) => {
    const cells = line.split(",").map((cell) => cell.trim());
    const record: Record<string, string> = {};
    header.forEach((field, index) => {
      record[field] = cells[index] ?? "";
    });
    return record;
  });
}

function parseBatch(text: string): Record<string, unknown>[] | null {
  const trimmed = text.trim();
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (!Array.isArray(parsed)) return null;
      if (!parsed.every((item) => item !== null && typeof item === "object")) {
        return null;
      }
      return parsed as Record<string, unknown>[];
    } catch {
      return null;
    }
  }
  return parseCsv(text);
}

function parseAmount(value: string): number | null {
  if (!/^\d+(\.\d{1,7})?$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Validate a batch locally. Amount exactly at the policy maximum is
 * allowed; expiry exactly at `now` is expired. Duplicate proof ids flag
 * every occurrence after the first.
 */
export function validateProofBatch(
  text: string,
  policy: ProofBatchPolicy,
  now: Date,
): ProofBatchReport {
  const fatal = (code: ProofBatchFindingCode, message: string): ProofBatchReport => ({
    rows: [],
    findings: [{ row: null, code, message }],
    validRowCount: 0,
    canUpload: false,
    digest: digestOf([]),
  });

  if (new TextEncoder().encode(text).length > policy.maxBytes) {
    return fatal("file-too-large", "Batch file exceeds the size limit.");
  }
  const records = parseBatch(text);
  if (records === null) {
    return fatal("malformed-file", "Batch file could not be parsed.");
  }
  if (records.length === 0) {
    return fatal("empty-batch", "Batch contains no rows.");
  }
  if (records.length > policy.maxRows) {
    return fatal("too-many-rows", "Batch exceeds the row limit.");
  }

  const findings: ProofBatchFinding[] = [];
  const rows: ProofBatchRow[] = [];
  const seenProofIds = new Set<string>();
  const maxAmount = parseAmount(policy.maxAmount);
  let validRowCount = 0;

  records.forEach((record, index) => {
    const rowNumber = index + 1;
    const rowFindings: ProofBatchFinding[] = [];
    const row = {} as ProofBatchRow;
    for (const field of FIELDS) {
      const value = record[field];
      row[field] = typeof value === "string" ? value.trim() : "";
      if (!row[field]) {
        rowFindings.push({
          row: rowNumber,
          code: "missing-field",
          message: `Row ${rowNumber} is missing ${field}.`,
        });
      }
    }
    if (row.proofId) {
      if (seenProofIds.has(row.proofId)) {
        rowFindings.push({
          row: rowNumber,
          code: "duplicate-proof",
          message: `Row ${rowNumber} duplicates proof ${row.proofId}.`,
        });
      } else {
        seenProofIds.add(row.proofId);
      }
    }
    if (
      row.issuerId &&
      !policy.authorizedIssuerIds.includes(row.issuerId)
    ) {
      rowFindings.push({
        row: rowNumber,
        code: "unauthorized-issuer",
        message: `Row ${rowNumber} is for an issuer you cannot import for.`,
      });
    }
    if (row.amount) {
      const amount = parseAmount(row.amount);
      if (amount === null || amount <= 0) {
        rowFindings.push({
          row: rowNumber,
          code: "invalid-amount",
          message: `Row ${rowNumber} has an invalid amount.`,
        });
      } else if (maxAmount !== null && amount > maxAmount) {
        rowFindings.push({
          row: rowNumber,
          code: "amount-over-policy",
          message: `Row ${rowNumber} exceeds the maximum amount.`,
        });
      }
    }
    if (row.asset && !policy.allowedAssets.includes(row.asset)) {
      rowFindings.push({
        row: rowNumber,
        code: "asset-not-allowed",
        message: `Row ${rowNumber} uses an asset that is not allowed.`,
      });
    }
    if (row.expiresAt) {
      const expiresMs = Date.parse(row.expiresAt);
      if (!Number.isFinite(expiresMs) || expiresMs <= now.getTime()) {
        rowFindings.push({
          row: rowNumber,
          code: "expired-proof",
          message: `Row ${rowNumber} is expired or has an invalid expiry.`,
        });
      }
    }
    if (rowFindings.length === 0) validRowCount += 1;
    findings.push(...rowFindings);
    rows.push(row);
  });

  return {
    rows,
    findings,
    validRowCount,
    canUpload: findings.length === 0,
    digest: digestOf(rows),
  };
}

/**
 * Release private rows for upload only after explicit confirmation of the
 * exact validated report. Throws on any finding or digest mismatch, so a
 * changed or invalid batch can never be partially uploaded.
 */
export function buildUploadPayload(
  report: ProofBatchReport,
  confirmation: { confirmed: boolean; digest: string },
): ProofBatchRow[] {
  if (!report.canUpload) {
    throw new Error("Batch has validation findings and cannot be uploaded.");
  }
  if (!confirmation.confirmed || confirmation.digest !== report.digest) {
    throw new Error("Upload requires confirmation of the validated report.");
  }
  return report.rows.map((row) => ({ ...row }));
}
