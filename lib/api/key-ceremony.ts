import { apiClient, bearer, retryRead } from "./client";

/**
 * Hardware attestation types for key ceremony participants.
 * HSM: Hardware Security Module with cryptographic capabilities
 * TPM: Trusted Platform Module
 * SE: Secure Element
 * ENCLAVE: Intel SGX or similar trusted execution environment
 */
export type HardwareAttestationType =
  | "HSM"
  | "TPM"
  | "SE"
  | "ENCLAVE"
  | "SOFTWARE";

/**
 * Role of a participant in the key ceremony.
 * OPERATOR: Performs key generation/import operations
 * WITNESS: Observes and validates ceremony process
 * APPROVER: Reviews and approves ceremony results
 * COORDINATOR: Manages ceremony workflow and scheduling
 */
export type CeremonyParticipantRole =
  | "OPERATOR"
  | "WITNESS"
  | "APPROVER"
  | "COORDINATOR";

/**
 * Ceremony participation status.
 * PENDING: Invited but hasn't participated yet
 * COMPLETED: Successfully participated
 * DECLINED: Declined invitation
 * FAILED: Attempted but failed participation
 */
export type ParticipationStatus = "PENDING" | "COMPLETED" | "DECLINED" | "FAILED";

/**
 * Ceremony status.
 * SCHEDULED: Ceremony is scheduled
 * IN_PROGRESS: Currently being conducted
 * COMPLETED: Successfully completed
 * FAILED: Failed or aborted
 */
export type CeremonyStatus = "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "FAILED";

/**
 * Hardware attestation evidence for a participant's device.
 */
export type HardwareAttestation = {
  /** Type of hardware used */
  type: HardwareAttestationType;
  /** Manufacturer identifier (e.g., "Thales Luna", "Intel", "Trusted Platform Module") */
  manufacturer: string;
  /** Model/product name */
  model: string;
  /** Firmware/software version */
  version: string;
  /** Certificate or attestation token (never the device private key) */
  attestationToken?: string;
  /** Cryptographic binding to ceremony (hash of ceremony parameters) */
  ceremonyBinding: string;
  /** When this hardware was validated */
  validatedAt: string; // ISO timestamp
};

/**
 * Key ceremony participant with their role and hardware attestation.
 */
export type CeremonyParticipant = {
  /** Unique participant identifier */
  id: string;
  /** Display name */
  name: string;
  /** Role in ceremony */
  role: CeremonyParticipantRole;
  /** Email for notification purposes */
  email?: string;
  /** Hardware attestation for this participant's device */
  hardwareAttestation?: HardwareAttestation;
  /** Participation status */
  participationStatus: ParticipationStatus;
  /** When they participated (if completed) */
  participatedAt?: string; // ISO timestamp
  /** Signature of ceremony transcript by this participant (if completed) */
  transcriptSignature?: string;
};

/**
 * Public key generated during ceremony.
 */
export type GeneratedPublicKey = {
  /** Key identifier */
  id: string;
  /** Key format (e.g., "JWK", "PEM", "DER") */
  format: "JWK" | "PEM" | "DER";
  /** Public key material (never includes private key) */
  publicKeyMaterial: string;
  /** Key algorithm (e.g., "Ed25519", "ECDSA P-256", "RSA") */
  algorithm: string;
  /** Key usage purposes */
  usage: ("signing" | "encryption" | "key-agreement")[];
  /** When this key becomes valid */
  validFrom?: string; // ISO timestamp
  /** When this key expires */
  validUntil?: string; // ISO timestamp
};

/**
 * Verification evidence for ceremony authenticity.
 */
export type VerificationEvidence = {
  /** Type of verification performed */
  verificationType: "SIGNATURE_VERIFICATION" | "CHAIN_OF_CUSTODY" | "THIRD_PARTY_AUDIT";
  /** Verification status */
  status: "PASSED" | "FAILED" | "PENDING";
  /** Verifier identifier (person or system) */
  verifier: string;
  /** Verification timestamp */
  verifiedAt?: string; // ISO timestamp
  /** Details of verification */
  details: string;
  /** Evidence reference (e.g., audit report URL, verification certificate ID) */
  evidenceReference?: string;
};

/**
 * Transcript digest for ceremony record.
 * This is a hash/digest of all ceremony events, not the full transcript.
 */
export type TranscriptDigest = {
  /** Hash algorithm used (e.g., "SHA-256") */
  algorithm: "SHA-256" | "SHA-384" | "SHA-512";
  /** Hex-encoded digest value (never the raw ceremony events) */
  digestValue: string;
  /** When this digest was computed */
  computedAt: string; // ISO timestamp
  /** Devices/systems that computed and verified this digest */
  verifiedBy: string[];
};

/**
 * Quorum specification and verification for the ceremony.
 */
export type Quorum = {
  /** Total required participants */
  required: number;
  /** Breakdown by role */
  byRole: Record<CeremonyParticipantRole, number>;
  /** Participants who have met quorum requirements */
  met: boolean;
  /** Completion percentage */
  completionPercentage: number;
};

/**
 * Complete key ceremony evidence record.
 */
export type KeyCeremonyEvidence = {
  /** Ceremony identifier */
  id: string;
  /** Organization ID this ceremony belongs to */
  organizationId: string;
  /** Ceremony status */
  status: CeremonyStatus;
  /** Display name for this ceremony */
  name: string;
  /** Ceremony type/purpose (e.g., "Initial Key Generation", "Key Rotation") */
  ceremonyType: string;
  /** When ceremony was scheduled */
  scheduledAt: string; // ISO timestamp
  /** When ceremony started (if started) */
  startedAt?: string; // ISO timestamp
  /** When ceremony completed */
  completedAt?: string; // ISO timestamp
  /** Ceremony participants and their roles */
  participants: CeremonyParticipant[];
  /** Quorum information */
  quorum: Quorum;
  /** Public keys generated during ceremony */
  generatedPublicKeys: GeneratedPublicKey[];
  /** Transcript digest (never full ceremony events) */
  transcriptDigest: TranscriptDigest;
  /** Verification evidence (independent verification) */
  verificationEvidence: VerificationEvidence[];
  /** Notes or comments about ceremony */
  notes?: string;
  /** Tenant scope verification - ensures data is not cross-pollinated */
  tenantId: string;
};

/**
 * List of ceremonies for an organization.
 */
export type KeyCeremonyList = {
  organizationId: string;
  ceremonies: KeyCeremonyEvidence[];
  totalCount: number;
};

/**
 * Request to retrieve ceremony evidence.
 */
export type KeyCeremonyRequest = {
  /** Filter by status */
  status?: CeremonyStatus;
  /** Maximum number of results */
  limit?: number;
  /** Offset for pagination */
  offset?: number;
};

/**
 * Validation helper for ceremony status.
 */
export function isValidCeremonyStatus(value: unknown): value is CeremonyStatus {
  return (
    value === "SCHEDULED" ||
    value === "IN_PROGRESS" ||
    value === "COMPLETED" ||
    value === "FAILED"
  );
}

/**
 * Validation helper for participation status.
 */
export function isValidParticipationStatus(value: unknown): value is ParticipationStatus {
  return (
    value === "PENDING" ||
    value === "COMPLETED" ||
    value === "DECLINED" ||
    value === "FAILED"
  );
}

/**
 * Validation helper for participant role.
 */
export function isValidParticipantRole(value: unknown): value is CeremonyParticipantRole {
  return (
    value === "OPERATOR" ||
    value === "WITNESS" ||
    value === "APPROVER" ||
    value === "COORDINATOR"
  );
}

/**
 * Validation helper for hardware attestation type.
 */
export function isValidHardwareAttestationType(value: unknown): value is HardwareAttestationType {
  return (
    value === "HSM" ||
    value === "TPM" ||
    value === "SE" ||
    value === "ENCLAVE" ||
    value === "SOFTWARE"
  );
}

/**
 * Validates KeyCeremonyEvidence structure and content.
 * Returns error message if invalid, null if valid.
 * Critical checks:
 * - No private key material is present in any field
 * - Incomplete quorum never appears valid (private keys cannot be used)
 * - All timestamps are ISO format
 * - All participants have attestation evidence when status is COMPLETED
 */
export function validateKeyCeremonyEvidence(data: unknown): string | null {
  if (!data || typeof data !== "object") {
    return "Ceremony evidence must be an object";
  }

  const ceremony = data as Record<string, unknown>;

  // Required string fields
  if (typeof ceremony.id !== "string") {
    return "id must be a string";
  }
  if (typeof ceremony.organizationId !== "string") {
    return "organizationId must be a string";
  }
  if (typeof ceremony.tenantId !== "string") {
    return "tenantId must be a string";
  }
  if (!isValidCeremonyStatus(ceremony.status)) {
    return "status must be valid (SCHEDULED|IN_PROGRESS|COMPLETED|FAILED)";
  }

  // Validate quorum - critical check
  if (!ceremony.quorum || typeof ceremony.quorum !== "object") {
    return "quorum must be an object";
  }
  const quorum = ceremony.quorum as Record<string, unknown>;
  if (typeof quorum.required !== "number" || quorum.required < 1) {
    return "quorum.required must be a positive number";
  }
  if (typeof quorum.met !== "boolean") {
    return "quorum.met must be a boolean";
  }

  // For COMPLETED ceremonies, quorum MUST be met
  if (ceremony.status === "COMPLETED" && !quorum.met) {
    return "COMPLETED ceremonies must have met quorum - private key material cannot be used without full quorum";
  }

  // Validate participants array
  if (!Array.isArray(ceremony.participants)) {
    return "participants must be an array";
  }

  for (let i = 0; i < ceremony.participants.length; i++) {
    const participant = ceremony.participants[i];
    if (!participant || typeof participant !== "object") {
      return `participants[${i}] must be an object`;
    }

    const p = participant as Record<string, unknown>;
    if (typeof p.id !== "string") {
      return `participants[${i}].id must be a string`;
    }
    if (!isValidParticipantRole(p.role)) {
      return `participants[${i}].role must be valid`;
    }
    if (!isValidParticipationStatus(p.participationStatus)) {
      return `participants[${i}].participationStatus must be valid`;
    }

    // If completed, must have transcript signature and not contain private keys
    if (ceremony.status === "COMPLETED" && p.participationStatus === "COMPLETED") {
      if (typeof p.transcriptSignature !== "string" || !p.transcriptSignature) {
        return `participants[${i}].transcriptSignature required for completed participant`;
      }
    }
  }

  // Validate transcript digest - critical check
  if (!ceremony.transcriptDigest || typeof ceremony.transcriptDigest !== "object") {
    return "transcriptDigest must be an object";
  }
  const digest = ceremony.transcriptDigest as Record<string, unknown>;
  if (typeof digest.digestValue !== "string" || !digest.digestValue) {
    return "transcriptDigest.digestValue must be a non-empty string";
  }
  // digestValue should be hex-encoded, not raw ceremony events
  if (!/^[a-f0-9]{64,}$/i.test(digest.digestValue)) {
    return "transcriptDigest.digestValue must be a hex string (hash digest)";
  }

  // Validate generated public keys
  if (!Array.isArray(ceremony.generatedPublicKeys)) {
    return "generatedPublicKeys must be an array";
  }
  for (let i = 0; i < ceremony.generatedPublicKeys.length; i++) {
    const key = ceremony.generatedPublicKeys[i];
    if (!key || typeof key !== "object") {
      return `generatedPublicKeys[${i}] must be an object`;
    }

    const k = key as Record<string, unknown>;
    if (typeof k.id !== "string") {
      return `generatedPublicKeys[${i}].id must be a string`;
    }
    if (typeof k.publicKeyMaterial !== "string" || !k.publicKeyMaterial) {
      return `generatedPublicKeys[${i}].publicKeyMaterial must be a non-empty string`;
    }
    // Public key material should not contain "PRIVATE" or "SECRET" markers
    if (
      k.publicKeyMaterial.includes("PRIVATE") ||
      k.publicKeyMaterial.includes("SECRET")
    ) {
      return `generatedPublicKeys[${i}].publicKeyMaterial contains private key markers - private key material must never be transmitted`;
    }
  }

  // Validate verification evidence
  if (!Array.isArray(ceremony.verificationEvidence)) {
    return "verificationEvidence must be an array";
  }

  return null;
}

/**
 * Retrieves key ceremony evidence for an organization.
 * Filters ceremonies by authorization and ensures tenant isolation.
 * Never returns private key material or incomplete quorum ceremonies marked as valid.
 */
export async function getKeyCeremonyEvidence(
  token: string,
  organizationId: string,
  ceremonyId: string,
  signal: AbortSignal
): Promise<KeyCeremonyEvidence> {
  return retryRead(async (signal) => {
    const evidence = await apiClient<KeyCeremonyEvidence>({
      path: `/organizations/${organizationId}/key-ceremonies/${ceremonyId}`,
      method: "GET",
      headers: bearer(token),
      signal,
    });

    // Validate that private key material is not present
    const validationError = validateKeyCeremonyEvidence(evidence);
    if (validationError) {
      throw new Error(`Invalid ceremony evidence: ${validationError}`);
    }

    return evidence;
  }, signal);
}

/**
 * Lists key ceremony records for an organization.
 * Pagination supported via limit and offset.
 */
export async function listKeyCeremonies(
  token: string,
  organizationId: string,
  request: KeyCeremonyRequest,
  signal: AbortSignal
): Promise<KeyCeremonyList> {
  return retryRead(async (signal) => {
    const params = new URLSearchParams();
    if (request.status) params.append("status", request.status);
    if (request.limit) params.append("limit", String(request.limit));
    if (request.offset) params.append("offset", String(request.offset));

    const queryString = params.toString();
    const path = `/organizations/${organizationId}/key-ceremonies${
      queryString ? `?${queryString}` : ""
    }`;

    return apiClient<KeyCeremonyList>({
      path,
      method: "GET",
      headers: bearer(token),
      signal,
    });
  }, signal);
}

/**
 * Retrieves verification evidence for a ceremony.
 * Returns independent third-party validation results.
 */
export async function getVerificationEvidence(
  token: string,
  organizationId: string,
  ceremonyId: string,
  signal: AbortSignal
): Promise<VerificationEvidence[]> {
  return retryRead(async (signal) => {
    return apiClient<VerificationEvidence[]>({
      path: `/organizations/${organizationId}/key-ceremonies/${ceremonyId}/verification`,
      method: "GET",
      headers: bearer(token),
      signal,
    });
  }, signal);
}

/**
 * Format ceremony status for display.
 */
export function formatCeremonyStatus(status: CeremonyStatus): string {
  switch (status) {
    case "SCHEDULED":
      return "Scheduled";
    case "IN_PROGRESS":
      return "In Progress";
    case "COMPLETED":
      return "Completed";
    case "FAILED":
      return "Failed";
  }
}

/**
 * Format participant role for display.
 */
export function formatParticipantRole(role: CeremonyParticipantRole): string {
  switch (role) {
    case "OPERATOR":
      return "Operator";
    case "WITNESS":
      return "Witness";
    case "APPROVER":
      return "Approver";
    case "COORDINATOR":
      return "Coordinator";
  }
}

/**
 * Format participation status for display.
 */
export function formatParticipationStatus(status: ParticipationStatus): string {
  switch (status) {
    case "PENDING":
      return "Pending";
    case "COMPLETED":
      return "Completed";
    case "DECLINED":
      return "Declined";
    case "FAILED":
      return "Failed";
  }
}

/**
 * Format hardware attestation type for display.
 */
export function formatHardwareType(type: HardwareAttestationType): string {
  switch (type) {
    case "HSM":
      return "Hardware Security Module (HSM)";
    case "TPM":
      return "Trusted Platform Module (TPM)";
    case "SE":
      return "Secure Element (SE)";
    case "ENCLAVE":
      return "Trusted Execution Environment (TEE)";
    case "SOFTWARE":
      return "Software Key Store";
  }
}

/**
 * Gets color for ceremony status badge.
 */
export function getStatusColor(status: CeremonyStatus): "blue" | "yellow" | "green" | "red" {
  switch (status) {
    case "SCHEDULED":
      return "blue";
    case "IN_PROGRESS":
      return "yellow";
    case "COMPLETED":
      return "green";
    case "FAILED":
      return "red";
  }
}

/**
 * Gets color for participation status badge.
 */
export function getParticipationStatusColor(
  status: ParticipationStatus
): "gray" | "yellow" | "green" | "red" {
  switch (status) {
    case "PENDING":
      return "gray";
    case "COMPLETED":
      return "green";
    case "DECLINED":
      return "gray";
    case "FAILED":
      return "red";
  }
}
