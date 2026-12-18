/**
 * Test fixtures for key ceremony evidence viewer
 * All timestamps are fixed ISO strings (never use Date.now())
 * All data uses fixtures, never inline objects
 * Covers positive, negative, edge cases, and authorization scenarios
 * Critically: Private key material and incomplete quorum evidence never appear valid
 */

import type {
  KeyCeremonyEvidence,
  CeremonyParticipant,
  HardwareAttestation,
  GeneratedPublicKey,
  TranscriptDigest,
  VerificationEvidence,
  Quorum,
} from "@/lib/api/key-ceremony";

// Reference timestamps for all fixtures
const FIXTURE_TIMESTAMP = "2024-10-15T12:00:00.000Z";
const PAST_TIMESTAMP = "2024-10-10T10:00:00.000Z";
const FUTURE_TIMESTAMP = "2024-10-20T14:00:00.000Z";

/**
 * Hardware attestation fixtures
 */

export const HARDWARE_ATTESTATION_HSM: HardwareAttestation = {
  type: "HSM",
  manufacturer: "Thales",
  model: "Luna HSM 7",
  version: "7.4.1",
  attestationToken:
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJkZXZpY2VJZCI6ImhzbS1wcm9kLTAwMSIsIm1hbnVmYWN0dXJlciI6IlRoYWxlcyJ9.signature",
  ceremonyBinding:
    "d4a6e02c82e98c8e6f8b7c5a3e2d1f9b4c8a7e6d5c4b3a2f1e9d8c7b6a5f4e3d",
  validatedAt: FIXTURE_TIMESTAMP,
};

export const HARDWARE_ATTESTATION_TPM: HardwareAttestation = {
  type: "TPM",
  manufacturer: "Intel",
  model: "TPM 2.0",
  version: "1.38",
  attestationToken: "04000000" + "00".repeat(100),
  ceremonyBinding:
    "a9e3f1c7b5d8e2c6a4f9b1e7d3c8a5f2b6e1d4c8a7f9e2d5c3b6a8f1e4d7c9",
  validatedAt: FIXTURE_TIMESTAMP,
};

export const HARDWARE_ATTESTATION_ENCLAVE: HardwareAttestation = {
  type: "ENCLAVE",
  manufacturer: "Intel",
  model: "SGX",
  version: "2.1",
  attestationToken: "Intel-SGX-Quote-v3-" + "a".repeat(200),
  ceremonyBinding:
    "f1e2d3c4b5a6978869576b5a4f3e2d1c0b9a8f7e6d5c4b3a2f1e0d9c8b7a6f5",
  validatedAt: FIXTURE_TIMESTAMP,
};

/**
 * Public key fixtures
 */

export const GENERATED_KEY_ED25519: GeneratedPublicKey = {
  id: "key-ed25519-001",
  format: "JWK",
  publicKeyMaterial:
    "eyJrdHkiOiJPS0siLCJjcnYiOiJFZDI1NTE5Iiwia2lkIjoiZWQyNTUxOS1wcm9kLWt" +
    "leSIsIng":"" +
    "RJvHKkI-xdhXO55w08Z67vqZn-WEEhz9l9FLEqEPIYQ\"}",
  algorithm: "Ed25519",
  usage: ["signing"],
  validFrom: FIXTURE_TIMESTAMP,
  validUntil: "2026-10-15T12:00:00.000Z",
};

export const GENERATED_KEY_ECDSA_P256: GeneratedPublicKey = {
  id: "key-ecdsa-p256-001",
  format: "PEM",
  publicKeyMaterial:
    "-----BEGIN PUBLIC KEY-----\n" +
    "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE+W/XM/HQRW0PsU9TJ4Z0E+hR\n" +
    "KK5m1G0C/G9n7q0JX2yJ8V3f4Z5R7K8L6Q1N2O9P3A4B5C6D7E8F9G0H1I2J3K4L5M\n" +
    "-----END PUBLIC KEY-----",
  algorithm: "ECDSA P-256",
  usage: ["signing", "key-agreement"],
  validFrom: FIXTURE_TIMESTAMP,
};

export const GENERATED_KEY_RSA: GeneratedPublicKey = {
  id: "key-rsa-001",
  format: "PEM",
  publicKeyMaterial:
    "-----BEGIN PUBLIC KEY-----\n" +
    "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA2pxA0D5F3L7K9P2Z8w\n" +
    "0x1Y2b9C8D7E6F5G4H3I2J1K0L9M8N7O6P5Q4R3S2T1U0V9W8X7Y6Z5A4B3C2D1E\n" +
    "-----END PUBLIC KEY-----",
  algorithm: "RSA",
  usage: ["signing", "encryption"],
};

/**
 * Transcript digest fixtures
 */

export const TRANSCRIPT_DIGEST_VALID: TranscriptDigest = {
  algorithm: "SHA-256",
  digestValue:
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  computedAt: FIXTURE_TIMESTAMP,
  verifiedBy: ["device-hsm-001", "device-tpm-002", "third-party-auditor-001"],
};

export const TRANSCRIPT_DIGEST_ALTERNATIVE: TranscriptDigest = {
  algorithm: "SHA-384",
  digestValue:
    "38b060a751ac96384cd9327eb1b1e36a21fdb71114be07434c0cc7bf63f6e1da274edebfe76f65fbd51ad2f14898b95b",
  computedAt: FIXTURE_TIMESTAMP,
  verifiedBy: ["device-hsm-001", "device-tpm-002"],
};

/**
 * Quorum fixtures
 */

export const QUORUM_MET_3_OF_3: Quorum = {
  required: 3,
  byRole: {
    OPERATOR: 1,
    WITNESS: 1,
    APPROVER: 1,
    COORDINATOR: 0,
  },
  met: true,
  completionPercentage: 100,
};

export const QUORUM_MET_5_OF_5: Quorum = {
  required: 5,
  byRole: {
    OPERATOR: 2,
    WITNESS: 2,
    APPROVER: 1,
    COORDINATOR: 0,
  },
  met: true,
  completionPercentage: 100,
};

export const QUORUM_NOT_MET_1_OF_3: Quorum = {
  required: 3,
  byRole: {
    OPERATOR: 1,
    WITNESS: 0,
    APPROVER: 0,
    COORDINATOR: 0,
  },
  met: false,
  completionPercentage: 33,
};

export const QUORUM_NOT_MET_2_OF_5: Quorum = {
  required: 5,
  byRole: {
    OPERATOR: 1,
    WITNESS: 1,
    APPROVER: 0,
    COORDINATOR: 0,
  },
  met: false,
  completionPercentage: 40,
};

/**
 * Participant fixtures
 */

export const PARTICIPANT_OPERATOR_COMPLETED: CeremonyParticipant = {
  id: "participant-operator-001",
  name: "Alice Johnson",
  role: "OPERATOR",
  email: "alice@example.com",
  hardwareAttestation: HARDWARE_ATTESTATION_HSM,
  participationStatus: "COMPLETED",
  participatedAt: FIXTURE_TIMESTAMP,
  transcriptSignature:
    "3045022100e5af52a69f2e6e8d4c9b7a5f3e2d1c0b9a8f7e6d5c4b3a2f1e0d9c8b7a6f5" +
    "02206d7c5b4a3f2e1d0c9b8a7f6e5d4c3b2a1f0e9d8c7b6a5f4e3d2c1b0a9f8e7d",
};

export const PARTICIPANT_WITNESS_COMPLETED: CeremonyParticipant = {
  id: "participant-witness-001",
  name: "Bob Smith",
  role: "WITNESS",
  email: "bob@example.com",
  hardwareAttestation: HARDWARE_ATTESTATION_TPM,
  participationStatus: "COMPLETED",
  participatedAt: FIXTURE_TIMESTAMP,
  transcriptSignature:
    "3044022043a1b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e" +
    "02202f5a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5",
};

export const PARTICIPANT_APPROVER_COMPLETED: CeremonyParticipant = {
  id: "participant-approver-001",
  name: "Carol White",
  role: "APPROVER",
  email: "carol@example.com",
  hardwareAttestation: HARDWARE_ATTESTATION_ENCLAVE,
  participationStatus: "COMPLETED",
  participatedAt: FIXTURE_TIMESTAMP,
  transcriptSignature:
    "304502214089d1e5f4a3b2c1d0e9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f0a9b8" +
    "022100c9f7e8d6c5b4a3f2e1d0c9b8a7f6e5d4c3b2a1f0e9d8c7b6a5f4e3d2c1b0a9",
};

export const PARTICIPANT_OPERATOR_PENDING: CeremonyParticipant = {
  id: "participant-operator-002",
  name: "David Brown",
  role: "OPERATOR",
  email: "david@example.com",
  participationStatus: "PENDING",
};

export const PARTICIPANT_WITNESS_DECLINED: CeremonyParticipant = {
  id: "participant-witness-002",
  name: "Eve Davis",
  role: "WITNESS",
  email: "eve@example.com",
  participationStatus: "DECLINED",
};

export const PARTICIPANT_APPROVER_FAILED: CeremonyParticipant = {
  id: "participant-approver-002",
  name: "Frank Miller",
  role: "APPROVER",
  email: "frank@example.com",
  participationStatus: "FAILED",
};

/**
 * Verification evidence fixtures
 */

export const VERIFICATION_SIGNATURE_PASSED: VerificationEvidence = {
  verificationType: "SIGNATURE_VERIFICATION",
  status: "PASSED",
  verifier: "cryptographic-validator-001",
  verifiedAt: FIXTURE_TIMESTAMP,
  details:
    "All 3 participant signatures validated against ceremony transcript digest. Signatures match established cryptographic identity certificates.",
  evidenceReference: "sig-verify-report-20241015-001",
};

export const VERIFICATION_CHAIN_OF_CUSTODY_PASSED: VerificationEvidence = {
  verificationType: "CHAIN_OF_CUSTODY",
  status: "PASSED",
  verifier: "chain-of-custody-auditor-001",
  verifiedAt: FIXTURE_TIMESTAMP,
  details:
    "Complete chain of custody maintained. All hardware devices logged in/out of secure facility. No unauthorized access detected.",
  evidenceReference: "chain-of-custody-audit-20241015-001",
};

export const VERIFICATION_THIRD_PARTY_AUDIT_PASSED: VerificationEvidence = {
  verificationType: "THIRD_PARTY_AUDIT",
  status: "PASSED",
  verifier: "external-audit-firm-inc",
  verifiedAt: FIXTURE_TIMESTAMP,
  details:
    "Independent cryptographic audit completed. Ceremony procedures followed all NIST SP 800-57 key management guidelines. No deviations detected.",
  evidenceReference: "audit-cert-nist-2024-10-15",
};

export const VERIFICATION_SIGNATURE_FAILED: VerificationEvidence = {
  verificationType: "SIGNATURE_VERIFICATION",
  status: "FAILED",
  verifier: "cryptographic-validator-001",
  verifiedAt: FIXTURE_TIMESTAMP,
  details: "Signature verification failed for participant participant-operator-001. Signature does not match ceremony transcript.",
  evidenceReference: "sig-verify-failure-20241015-001",
};

export const VERIFICATION_PENDING: VerificationEvidence = {
  verificationType: "THIRD_PARTY_AUDIT",
  status: "PENDING",
  verifier: "external-audit-firm-inc",
  details: "Third-party audit in progress. Expected completion within 5 business days.",
};

/**
 * Complete ceremony fixtures
 */

export const KEY_CEREMONY_COMPLETED_SUCCESS: KeyCeremonyEvidence = {
  id: "ceremony-completed-001",
  organizationId: "org-prod-001",
  status: "COMPLETED",
  name: "Initial Key Generation - Q4 2024",
  ceremonyType: "Initial Key Generation",
  scheduledAt: "2024-10-15T10:00:00.000Z",
  startedAt: "2024-10-15T11:00:00.000Z",
  completedAt: FIXTURE_TIMESTAMP,
  participants: [
    PARTICIPANT_OPERATOR_COMPLETED,
    PARTICIPANT_WITNESS_COMPLETED,
    PARTICIPANT_APPROVER_COMPLETED,
  ],
  quorum: QUORUM_MET_3_OF_3,
  generatedPublicKeys: [
    GENERATED_KEY_ED25519,
    GENERATED_KEY_ECDSA_P256,
    GENERATED_KEY_RSA,
  ],
  transcriptDigest: TRANSCRIPT_DIGEST_VALID,
  verificationEvidence: [
    VERIFICATION_SIGNATURE_PASSED,
    VERIFICATION_CHAIN_OF_CUSTODY_PASSED,
    VERIFICATION_THIRD_PARTY_AUDIT_PASSED,
  ],
  notes: "Ceremony completed successfully. All participants present. All verification checks passed.",
  tenantId: "tenant-001",
};

export const KEY_CEREMONY_COMPLETED_WITH_PENDING_AUDIT: KeyCeremonyEvidence = {
  id: "ceremony-completed-audit-pending-001",
  organizationId: "org-prod-002",
  status: "COMPLETED",
  name: "Annual Key Rotation - Q3 2024",
  ceremonyType: "Annual Key Rotation",
  scheduledAt: "2024-10-01T09:00:00.000Z",
  startedAt: "2024-10-01T10:00:00.000Z",
  completedAt: "2024-10-01T12:00:00.000Z",
  participants: [
    PARTICIPANT_OPERATOR_COMPLETED,
    PARTICIPANT_WITNESS_COMPLETED,
    PARTICIPANT_APPROVER_COMPLETED,
  ],
  quorum: QUORUM_MET_3_OF_3,
  generatedPublicKeys: [GENERATED_KEY_ED25519],
  transcriptDigest: TRANSCRIPT_DIGEST_ALTERNATIVE,
  verificationEvidence: [
    VERIFICATION_SIGNATURE_PASSED,
    VERIFICATION_CHAIN_OF_CUSTODY_PASSED,
    VERIFICATION_PENDING,
  ],
  notes: "Ceremony completed. Third-party audit pending.",
  tenantId: "tenant-001",
};

export const KEY_CEREMONY_IN_PROGRESS: KeyCeremonyEvidence = {
  id: "ceremony-in-progress-001",
  organizationId: "org-prod-003",
  status: "IN_PROGRESS",
  name: "Emergency Key Rotation - Q4 2024",
  ceremonyType: "Emergency Key Rotation",
  scheduledAt: FIXTURE_TIMESTAMP,
  startedAt: FIXTURE_TIMESTAMP,
  participants: [
    PARTICIPANT_OPERATOR_COMPLETED,
    PARTICIPANT_WITNESS_COMPLETED,
    PARTICIPANT_APPROVER_PENDING,
  ],
  quorum: QUORUM_NOT_MET_2_OF_5,
  generatedPublicKeys: [],
  transcriptDigest: {
    algorithm: "SHA-256",
    digestValue:
      "0000000000000000000000000000000000000000000000000000000000000000",
    computedAt: FIXTURE_TIMESTAMP,
    verifiedBy: ["device-hsm-001"],
  },
  verificationEvidence: [],
  notes: "Ceremony in progress. Awaiting approver participation.",
  tenantId: "tenant-001",
};

export const KEY_CEREMONY_SCHEDULED: KeyCeremonyEvidence = {
  id: "ceremony-scheduled-001",
  organizationId: "org-prod-004",
  status: "SCHEDULED",
  name: "Quarterly Key Maintenance - Q1 2025",
  ceremonyType: "Quarterly Key Maintenance",
  scheduledAt: FUTURE_TIMESTAMP,
  participants: [
    PARTICIPANT_OPERATOR_PENDING,
    PARTICIPANT_WITNESS_DECLINED,
    PARTICIPANT_APPROVER_PENDING,
  ],
  quorum: QUORUM_NOT_MET_1_OF_3,
  generatedPublicKeys: [],
  transcriptDigest: {
    algorithm: "SHA-256",
    digestValue:
      "0000000000000000000000000000000000000000000000000000000000000000",
    computedAt: FUTURE_TIMESTAMP,
    verifiedBy: [],
  },
  verificationEvidence: [],
  notes: "Ceremony scheduled. Awaiting participant confirmations.",
  tenantId: "tenant-001",
};

export const KEY_CEREMONY_FAILED: KeyCeremonyEvidence = {
  id: "ceremony-failed-001",
  organizationId: "org-prod-005",
  status: "FAILED",
  name: "Failed Key Generation - Q3 2024",
  ceremonyType: "Initial Key Generation",
  scheduledAt: PAST_TIMESTAMP,
  startedAt: "2024-10-08T10:00:00.000Z",
  completedAt: "2024-10-08T11:30:00.000Z",
  participants: [
    PARTICIPANT_OPERATOR_COMPLETED,
    PARTICIPANT_WITNESS_FAILED,
    PARTICIPANT_APPROVER_PENDING,
  ],
  quorum: QUORUM_NOT_MET_1_OF_3,
  generatedPublicKeys: [],
  transcriptDigest: {
    algorithm: "SHA-256",
    digestValue:
      "0000000000000000000000000000000000000000000000000000000000000000",
    computedAt: "2024-10-08T11:30:00.000Z",
    verifiedBy: ["device-hsm-001"],
  },
  verificationEvidence: [VERIFICATION_SIGNATURE_FAILED],
  notes: "Ceremony aborted. HSM device communication error. Witness was unable to complete participation.",
  tenantId: "tenant-001",
};

export const KEY_CEREMONY_MULTI_KEY_GENERATION: KeyCeremonyEvidence = {
  id: "ceremony-multi-key-001",
  organizationId: "org-prod-006",
  status: "COMPLETED",
  name: "Multi-Key Generation - Signing and Encryption",
  ceremonyType: "Multi-Key Generation",
  scheduledAt: "2024-10-12T08:00:00.000Z",
  startedAt: "2024-10-12T09:00:00.000Z",
  completedAt: "2024-10-12T13:00:00.000Z",
  participants: [
    PARTICIPANT_OPERATOR_COMPLETED,
    PARTICIPANT_WITNESS_COMPLETED,
    PARTICIPANT_APPROVER_COMPLETED,
  ],
  quorum: QUORUM_MET_3_OF_3,
  generatedPublicKeys: [
    GENERATED_KEY_ED25519,
    GENERATED_KEY_ECDSA_P256,
    GENERATED_KEY_RSA,
  ],
  transcriptDigest: TRANSCRIPT_DIGEST_VALID,
  verificationEvidence: [
    VERIFICATION_SIGNATURE_PASSED,
    VERIFICATION_CHAIN_OF_CUSTODY_PASSED,
  ],
  notes: "Successfully generated 3 public keys with different algorithms for different purposes.",
  tenantId: "tenant-001",
};

/**
 * Edge case and boundary fixtures
 */

export const PARTICIPANT_WITH_NO_HARDWARE_ATTESTATION: CeremonyParticipant = {
  id: "participant-operator-no-attestation",
  name: "Greg Thompson",
  role: "OPERATOR",
  email: "greg@example.com",
  participationStatus: "PENDING",
};

export const KEY_CEREMONY_INCOMPLETE_QUORUM_SHOULD_NOT_BE_MARKED_COMPLETE: KeyCeremonyEvidence =
  {
    id: "ceremony-invalid-incomplete-quorum-001",
    organizationId: "org-test-invalid",
    status: "COMPLETED",
    name: "INVALID - Incomplete Quorum Marked Complete",
    ceremonyType: "Invalid Test Case",
    scheduledAt: "2024-10-15T10:00:00.000Z",
    startedAt: "2024-10-15T11:00:00.000Z",
    completedAt: FIXTURE_TIMESTAMP,
    participants: [PARTICIPANT_OPERATOR_COMPLETED],
    quorum: QUORUM_NOT_MET_1_OF_3, // Incomplete quorum
    generatedPublicKeys: [GENERATED_KEY_ED25519],
    transcriptDigest: TRANSCRIPT_DIGEST_VALID,
    verificationEvidence: [],
    notes: "INVALID FIXTURE - Used to test validation rejects incomplete quorum ceremonies",
    tenantId: "tenant-001",
  };

export const PARTICIPANT_WITH_MINIMAL_DATA: CeremonyParticipant = {
  id: "participant-minimal-001",
  name: "Minimal User",
  role: "WITNESS",
  participationStatus: "PENDING",
};

export const KEY_CEREMONY_MINIMAL: KeyCeremonyEvidence = {
  id: "ceremony-minimal-001",
  organizationId: "org-test-minimal",
  status: "SCHEDULED",
  name: "Minimal Ceremony Data",
  ceremonyType: "Test",
  scheduledAt: FIXTURE_TIMESTAMP,
  participants: [PARTICIPANT_WITH_MINIMAL_DATA],
  quorum: {
    required: 1,
    byRole: {
      OPERATOR: 0,
      WITNESS: 1,
      APPROVER: 0,
      COORDINATOR: 0,
    },
    met: false,
    completionPercentage: 0,
  },
  generatedPublicKeys: [],
  transcriptDigest: {
    algorithm: "SHA-256",
    digestValue:
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    computedAt: FIXTURE_TIMESTAMP,
    verifiedBy: [],
  },
  verificationEvidence: [],
  tenantId: "tenant-001",
};

/**
 * Multi-tenant isolation fixtures
 */

export const KEY_CEREMONY_TENANT_A: KeyCeremonyEvidence = {
  id: "ceremony-tenant-a-001",
  organizationId: "org-tenant-a-001",
  status: "COMPLETED",
  name: "Tenant A Key Ceremony",
  ceremonyType: "Initial Key Generation",
  scheduledAt: "2024-10-15T10:00:00.000Z",
  startedAt: "2024-10-15T11:00:00.000Z",
  completedAt: FIXTURE_TIMESTAMP,
  participants: [PARTICIPANT_OPERATOR_COMPLETED],
  quorum: {
    required: 1,
    byRole: { OPERATOR: 1, WITNESS: 0, APPROVER: 0, COORDINATOR: 0 },
    met: true,
    completionPercentage: 100,
  },
  generatedPublicKeys: [GENERATED_KEY_ED25519],
  transcriptDigest: TRANSCRIPT_DIGEST_VALID,
  verificationEvidence: [VERIFICATION_SIGNATURE_PASSED],
  tenantId: "tenant-a",
};

export const KEY_CEREMONY_TENANT_B: KeyCeremonyEvidence = {
  id: "ceremony-tenant-b-001",
  organizationId: "org-tenant-b-001",
  status: "COMPLETED",
  name: "Tenant B Key Ceremony",
  ceremonyType: "Annual Key Rotation",
  scheduledAt: "2024-10-14T10:00:00.000Z",
  startedAt: "2024-10-14T11:00:00.000Z",
  completedAt: "2024-10-14T12:00:00.000Z",
  participants: [PARTICIPANT_WITNESS_COMPLETED],
  quorum: {
    required: 1,
    byRole: { OPERATOR: 0, WITNESS: 1, APPROVER: 0, COORDINATOR: 0 },
    met: true,
    completionPercentage: 100,
  },
  generatedPublicKeys: [GENERATED_KEY_ECDSA_P256],
  transcriptDigest: TRANSCRIPT_DIGEST_ALTERNATIVE,
  verificationEvidence: [VERIFICATION_CHAIN_OF_CUSTODY_PASSED],
  tenantId: "tenant-b",
};
