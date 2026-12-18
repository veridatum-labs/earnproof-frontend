import type {
  AuthenticatorList,
  AuthenticatorRecord,
  AuthenticatorRevocationResult,
} from "@/lib/api/authenticators";

/**
 * Fixture: Minimal valid authenticator record
 * Used for basic rendering tests and boundary cases
 */
export const minimalAuthenticatorFixture = (): AuthenticatorRecord => ({
  id: "auth-minimal",
  name: "Minimal Authenticator",
  type: "passkey",
  attestationTrust: "UNVERIFIED",
  revocation: { isRevoked: false },
  backupEligibility: "DEVICE_ONLY",
  usage: {
    createdAt: "2024-01-01T00:00:00Z",
    usageCount: 0,
  },
  credentialId: "cred-minimal",
});

/**
 * Fixture: Fully populated authenticator record
 * Used for complete feature tests with all fields populated
 */
export const fullAuthenticatorFixture = (): AuthenticatorRecord => ({
  id: "auth-full",
  name: "iPhone 15 Pro",
  type: "passkey",
  attestationTrust: "TRUSTED",
  revocation: { isRevoked: false },
  backupEligibility: "AVAILABLE",
  usage: {
    createdAt: "2024-01-01T00:00:00Z",
    lastUsedAt: "2024-01-15T10:30:00Z",
    usageCount: 42,
  },
  credentialId: "cred-full",
  aaguid: "00000000-0000-0000-0000-000000000000",
});

/**
 * Fixture: Revoked authenticator record
 * Used for revocation state tests
 */
export const revokedAuthenticatorFixture = (): AuthenticatorRecord => ({
  id: "auth-revoked",
  name: "Old Security Key",
  type: "security_key",
  attestationTrust: "REVOKED",
  revocation: {
    isRevoked: true,
    revokedAt: "2024-01-10T00:00:00Z",
    revocationReason: "Device lost",
  },
  backupEligibility: "DEVICE_ONLY",
  usage: {
    createdAt: "2023-12-01T00:00:00Z",
    lastUsedAt: "2024-01-05T10:00:00Z",
    usageCount: 10,
  },
  credentialId: "cred-revoked",
});

/**
 * Fixture: Authenticator with UNVERIFIED attestation
 * Used for trust status tests
 */
export const unverifiedAttestationFixture = (): AuthenticatorRecord => ({
  id: "auth-unverified",
  name: "Third-party Security Key",
  type: "security_key",
  attestationTrust: "UNVERIFIED",
  revocation: { isRevoked: false },
  backupEligibility: "DEVICE_ONLY",
  usage: {
    createdAt: "2024-01-05T00:00:00Z",
    lastUsedAt: "2024-01-18T14:22:00Z",
    usageCount: 15,
  },
  credentialId: "cred-unverified",
});

/**
 * Fixture: Biometric authenticator
 * Used for different authenticator type tests
 */
export const biometricAuthenticatorFixture = (): AuthenticatorRecord => ({
  id: "auth-biometric",
  name: "Face ID",
  type: "biometric",
  attestationTrust: "TRUSTED",
  revocation: { isRevoked: false },
  backupEligibility: "RECOVERY_DISABLED",
  usage: {
    createdAt: "2024-01-02T00:00:00Z",
    lastUsedAt: "2024-01-19T09:00:00Z",
    usageCount: 50,
  },
  credentialId: "cred-biometric",
});

/**
 * Fixture: Authenticator list with single item
 * Used for list display tests
 */
export const singleAuthenticatorListFixture = (): AuthenticatorList => ({
  userId: "user-123",
  authenticators: [fullAuthenticatorFixture()],
  totalCount: 1,
  retrievedAt: "2024-01-20T12:00:00Z",
});

/**
 * Fixture: Authenticator list with multiple items
 * Used for comprehensive list rendering tests
 */
export const multipleAuthenticatorsListFixture = (): AuthenticatorList => ({
  userId: "user-123",
  authenticators: [
    fullAuthenticatorFixture(),
    revokedAuthenticatorFixture(),
    unverifiedAttestationFixture(),
    biometricAuthenticatorFixture(),
  ],
  totalCount: 4,
  retrievedAt: "2024-01-20T12:00:00Z",
});

/**
 * Fixture: Empty authenticator list
 * Used for empty state tests
 */
export const emptyAuthenticatorListFixture = (): AuthenticatorList => ({
  userId: "user-123",
  authenticators: [],
  totalCount: 0,
  retrievedAt: "2024-01-20T12:00:00Z",
});

/**
 * Fixture: Successful revocation result
 * Used for revocation operation tests
 */
export const successfulRevocationFixture = (
  authenticatorId: string = "auth-1",
): AuthenticatorRevocationResult => ({
  authenticatorId,
  success: true,
  revokedAt: "2024-01-20T12:00:00Z",
  requestId: "req-12345-abcde",
});

/**
 * Fixture: Revocation result with specific timestamp
 * Used for idempotency and timestamp consistency tests
 */
export const revocationWithTimestampFixture = (
  authenticatorId: string = "auth-1",
  timestamp: string = "2024-01-15T00:00:00Z",
): AuthenticatorRevocationResult => ({
  authenticatorId,
  success: true,
  revokedAt: timestamp,
  requestId: `req-${Date.now()}`,
});

/**
 * Fixture: Multiple authenticators with varying trust states
 * Used for comprehensive trust state display tests
 */
export const mixedTrustStatesListFixture = (): AuthenticatorList => ({
  userId: "user-123",
  authenticators: [
    {
      id: "auth-trusted",
      name: "Trusted Authenticator",
      type: "passkey",
      attestationTrust: "TRUSTED",
      revocation: { isRevoked: false },
      backupEligibility: "AVAILABLE",
      usage: {
        createdAt: "2024-01-01T00:00:00Z",
        lastUsedAt: "2024-01-19T10:00:00Z",
        usageCount: 100,
      },
      credentialId: "cred-trusted",
    },
    {
      id: "auth-unverified",
      name: "Unverified Authenticator",
      type: "security_key",
      attestationTrust: "UNVERIFIED",
      revocation: { isRevoked: false },
      backupEligibility: "DEVICE_ONLY",
      usage: {
        createdAt: "2024-01-05T00:00:00Z",
        lastUsedAt: "2024-01-18T14:22:00Z",
        usageCount: 15,
      },
      credentialId: "cred-unverified",
    },
    {
      id: "auth-not-provided",
      name: "No Attestation",
      type: "biometric",
      attestationTrust: "NOT_PROVIDED",
      revocation: { isRevoked: false },
      backupEligibility: "RECOVERY_DISABLED",
      usage: {
        createdAt: "2024-01-10T00:00:00Z",
        usageCount: 5,
      },
      credentialId: "cred-no-attest",
    },
    {
      id: "auth-revoked-cert",
      name: "Revoked Certificate",
      type: "security_key",
      attestationTrust: "REVOKED",
      revocation: {
        isRevoked: true,
        revokedAt: "2024-01-14T00:00:00Z",
        revocationReason: "Certificate revoked",
      },
      backupEligibility: "DEVICE_ONLY",
      usage: {
        createdAt: "2023-12-20T00:00:00Z",
        lastUsedAt: "2024-01-13T16:45:00Z",
        usageCount: 8,
      },
      credentialId: "cred-revoked-cert",
    },
  ],
  totalCount: 4,
  retrievedAt: "2024-01-20T12:00:00Z",
});

/**
 * Fixture: Multiple authenticators with varying backup eligibility
 * Used for backup status display tests
 */
export const mixedBackupEligibilityListFixture = (): AuthenticatorList => ({
  userId: "user-123",
  authenticators: [
    {
      id: "auth-backup-available",
      name: "Backup Available",
      type: "passkey",
      attestationTrust: "TRUSTED",
      revocation: { isRevoked: false },
      backupEligibility: "AVAILABLE",
      usage: {
        createdAt: "2024-01-01T00:00:00Z",
        lastUsedAt: "2024-01-19T10:00:00Z",
        usageCount: 50,
      },
      credentialId: "cred-backup-avail",
    },
    {
      id: "auth-device-only",
      name: "Device Only",
      type: "biometric",
      attestationTrust: "TRUSTED",
      revocation: { isRevoked: false },
      backupEligibility: "DEVICE_ONLY",
      usage: {
        createdAt: "2024-01-05T00:00:00Z",
        lastUsedAt: "2024-01-18T14:22:00Z",
        usageCount: 75,
      },
      credentialId: "cred-device-only",
    },
    {
      id: "auth-recovery-disabled",
      name: "Recovery Disabled",
      type: "security_key",
      attestationTrust: "UNVERIFIED",
      revocation: { isRevoked: false },
      backupEligibility: "RECOVERY_DISABLED",
      usage: {
        createdAt: "2024-01-10T00:00:00Z",
        usageCount: 3,
      },
      credentialId: "cred-recovery-disabled",
    },
  ],
  totalCount: 3,
  retrievedAt: "2024-01-20T12:00:00Z",
});

/**
 * Fixture: Authenticators with different usage patterns
 * Used for usage statistics and metadata tests
 */
export const variousUsagePatternFixture = (): AuthenticatorList => ({
  userId: "user-123",
  authenticators: [
    {
      id: "auth-high-usage",
      name: "Primary Authenticator",
      type: "passkey",
      attestationTrust: "TRUSTED",
      revocation: { isRevoked: false },
      backupEligibility: "AVAILABLE",
      usage: {
        createdAt: "2023-06-01T00:00:00Z",
        lastUsedAt: "2024-01-19T23:59:00Z",
        usageCount: 500,
      },
      credentialId: "cred-high-usage",
    },
    {
      id: "auth-never-used",
      name: "Backup Authenticator",
      type: "security_key",
      attestationTrust: "TRUSTED",
      revocation: { isRevoked: false },
      backupEligibility: "DEVICE_ONLY",
      usage: {
        createdAt: "2024-01-19T00:00:00Z",
        usageCount: 0,
      },
      credentialId: "cred-never-used",
    },
    {
      id: "auth-moderate-usage",
      name: "Secondary Key",
      type: "biometric",
      attestationTrust: "TRUSTED",
      revocation: { isRevoked: false },
      backupEligibility: "RECOVERY_DISABLED",
      usage: {
        createdAt: "2024-01-15T00:00:00Z",
        lastUsedAt: "2024-01-19T18:30:00Z",
        usageCount: 25,
      },
      credentialId: "cred-moderate",
    },
  ],
  totalCount: 3,
  retrievedAt: "2024-01-20T12:00:00Z",
});
