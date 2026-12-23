/**
 * AUTO-GENERATED. Do not edit.
 * Source: lib/api/openapi/earnproof-api.v1.json
 * Spec version: 1.0.0
 * These types must not overwrite hand-authored UI models in
 * lib/api/client-contracts.ts or components/.
 */

export const API_SPEC_SOURCE = "lib/api/openapi/earnproof-api.v1.json" as const;
export const API_SPEC_VERSION = "1.0.0" as const;
export interface RemoteSession {
  id: string;
  deviceLabel?: string;
  createdAt?: string | null;
  firstSeenAt?: string | null;
  lastSeenAt?: string | null;
  lastUsedAt?: string | null;
  expiresAt: string;
  revokedAt?: string | null;
  current?: boolean;
  isCurrent?: boolean;
}

export interface SessionInventoryEnvelope {
  sessions: Array<RemoteSession>;
  total: number;
}

export type RemoteSessionInventory = unknown;

export interface SessionRevocation {
  status: "ok";
  revokedSessionId: string;
}

export interface OtherSessionsRevoked {
  status: "ok";
  revokedCount: number;
}

export interface SessionLogout {
  status: "ok";
}

export interface HealthResponse {
  status: string;
  service: string;
  database: "ok" | "error";
  timestamp: string;
}

export interface CreateChallengeRequest {
  walletAddress: string;
}

export interface AuthChallengeResponse {
  id: string;
  message: string;
  expiresAt: string;
}

export interface VerifyChallengeRequest {
  challengeId: string;
  walletAddress: string;
  signature: string;
}

export interface AuthUser {
  id: string;
  walletAddress: string;
  walletHash: string;
  role: "WORKER" | "ISSUER" | "ADMIN" | "DEVELOPER" | "worker";
}

export interface AuthSession {
  token: string;
  tokenType: string;
  sessionId?: string;
  expiresAt?: string;
}

export interface AuthVerifyResponse {
  user: AuthUser;
  session: AuthSession;
}

export type PaymentClassification = "INCOME" | "REIMBURSEMENT" | "PERSONAL_TRANSFER" | "UNKNOWN" | "EXCLUDED";

export interface Payment {
  id: string;
  stellarTransactionHash: string;
  operationId?: string;
  sourceAddress: string;
  destinationAddress?: string;
  assetCode: string;
  assetIssuer?: string | null;
  occurredAt: string;
  classification: PaymentClassification;
  isEligible: boolean;
}

export interface PaymentSyncResult {
  created?: number;
  updated?: number;
  skipped?: number;
}

export interface UpdatePaymentClassificationRequest {
  classification: PaymentClassification;
}

export interface CreateMinimumIncomeProofRequest {
  selectedPaymentIds: Array<string>;
  thresholdAmount: string;
  assetCode: string;
  assetIssuer?: string;
  periodStart: string;
  periodEnd: string;
  expiresInDays?: number;
}

export interface SignedCredential {
  id: string;
  type?: string;
  schemaVersion: string;
  issuer?: string;
  subject: {
  walletHash: string;
};
  claim: {
  operator: "gte";
  thresholdAmount: string;
  assetCode: string;
  assetIssuer?: string | null;
  periodStart: string;
  periodEnd: string;
  qualifyingPaymentCount: number;
};
  privacy: {
  exactIncomeHidden: boolean;
  sourceTransactionsHidden: boolean;
};
  issuedAt: string;
  expiresAt: string;
  proof: {
  type: string;
  credentialHash: string;
  signature: string;
};
}

export interface ProofSummary {
  id: string;
  type: string;
  schemaVersion: string;
  network: string;
  issuedAt: string;
  expiresAt: string;
  revokedAt?: string | null;
}

export interface VerificationSource {
  id: string;
  type: "issuer" | "contract" | "stellar_account" | "backend_registry";
  status: "verified" | "unavailable" | "failed";
  name?: string;
  description?: string;
}

export interface VerificationObservation {
  checkpointId: string;
  timestamp: string;
  sourceId: string;
  observationType: "signature_check" | "issuer_check" | "expiration_check" | "revocation_check" | "account_check";
  result: boolean;
  details?: string;
}

export interface VerificationCheckpoint {
  id: string;
  name: string;
  order: number;
  description?: string;
}

export interface MissingProvenanceLink {
  sourceId: string;
  reason: "timeout" | "network_error" | "permission_denied" | "not_applicable";
  retryable?: boolean;
}

export interface ProvenianceChain {
  sources: Array<VerificationSource>;
  checkpoints: Array<VerificationCheckpoint>;
  observations: Array<VerificationObservation>;
  verificationPath: Array<string>;
  missingLinks?: Array<MissingProvenanceLink>;
}

export interface VerifyProofResponse {
  result: "VALID" | "EXPIRED" | "REVOKED" | "INVALID_SIGNATURE" | "UNKNOWN_PROOF" | "UNVERIFIED_ISSUER";
  status: "valid" | "expired" | "revoked" | "unknown" | "invalid";
  credential?: SignedCredential;
  proof?: ProofSummary;
  provenance?: ProvenianceChain;
}

export interface ProofCreated {
  proofId: string;
  status: string;
  verificationUrl: string;
  credential: SignedCredential;
}

export interface RecurringIncomeProof {
  proofId: string;
  status: string;
  verificationUrl: string;
  credential: SignedCredential;
}

export interface Issuer {
  id: string;
  name: string;
  status: "ACTIVE" | "PENDING" | "SUSPENDED" | "REVOKED";
  organizationId?: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  website?: string | null;
  status: "ACTIVE" | "PENDING" | "SUSPENDED" | "REVOKED" | "DELETED";
}

export interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  scopes: Array<string>;
  expiresAt?: string | null;
  createdAt?: string | null;
}

export interface CreateWebhookRequest {
  url: string;
  events: Array<"proof.created" | "proof.verified" | "proof.revoked">;
}

export interface Webhook {
  id: string;
  url: string;
  events: Array<string>;
  status: "ACTIVE" | "DISABLED";
}

export interface ActivityEvent {
  id: string;
  category: "auth" | "key" | "session" | "admin";
  action: string;
  outcome: "success" | "failure" | "pending";
  occurredAt: string;
  ipAddressMasked?: string;
  locationLabel?: string;
  walletAddressMasked?: string;
  apiKeyIdMasked?: string;
  sessionIdMasked?: string;
  targetLabel?: string;
}

export interface ActivityPage {
  events: Array<ActivityEvent>;
  nextCursor: string | null;
}

export interface CspViolationGroup {
  id: string;
  directive: "default-src" | "script-src" | "script-src-elem" | "script-src-attr" | "style-src" | "style-src-elem" | "style-src-attr" | "img-src" | "font-src" | "connect-src" | "media-src" | "worker-src" | "manifest-src" | "object-src" | "base-uri" | "form-action" | "frame-src" | "frame-ancestors" | "child-src";
  routeCategory: "public" | "verify" | "embed" | "proofs" | "settings" | "issuers" | "developers" | "other";
  release: string;
  firstSeenRelease: string;
  blockedKind: "inline" | "eval" | "data" | "blob" | "same-origin" | "third-party" | "unknown";
  count: number;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface CspViolationReport {
  generatedAt: string;
  windowStart: string;
  windowEnd: string;
  currentRelease: string;
  releases: Array<string>;
  groups: Array<CspViolationGroup>;
  nextCursor: string | null;
}

export interface ApiError {
  statusCode: number;
  code: "VALIDATION_ERROR" | "INVALID_INPUT" | "MISSING_TOKEN" | "INVALID_TOKEN" | "EXPIRED_TOKEN" | "INVALID_CREDENTIALS" | "SESSION_EXPIRED" | "FORBIDDEN" | "NOT_FOUND" | "PAYMENT_NOT_FOUND" | "PAYMENT_NOT_ELIGIBLE" | "PAYMENT_EXCLUDED" | "CONFLICT" | "TOO_MANY_REQUESTS" | "DEPENDENCY_UNAVAILABLE" | "INTERNAL_ERROR";
  message: string;
  requestId: string;
  violations?: Array<{
  field: string;
  message: string;
}>;
}

export interface ShareLink {
  id: string;
  proofId: string;
  expiresInHours: number;
  expiresAt: string;
  discloseAmount: boolean;
  discloseSender: boolean;
  createdAt: string;
  revokedAt: string | null;
}

export interface ShareLinkPage {
  links: Array<ShareLink>;
}

export interface ShareLinkCreated {
  token: string;
  record: ShareLink;
}

export interface CreateShareLink {
  proofId: string;
  expiresInHours: 1 | 24 | 72 | 168;
  discloseAmount: boolean;
  discloseSender: boolean;
}

export interface ShareAccessEvent {
  id: string;
  shareLinkId: string;
  outcome: "ACCEPTED" | "EXPIRED" | "REJECTED";
  occurredAt: string;
}

export interface ShareAccessSummary {
  shareLinkId: string;
  totalAttempts: number;
  acceptedCount: number;
  expiredCount: number;
  rejectedCount: number;
  recent: Array<ShareAccessEvent>;
}

export interface TrustedSource {
  id: string;
  organizationId: string;
  name: string;
  issuerId: string;
  network: "testnet" | "public";
  status: "ACTIVE" | "DISABLED" | "DELETED";
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface TrustedSourcePage {
  sources: Array<TrustedSource>;
}

export interface TrustedSourceInput {
  name: string;
  issuerId: string;
  network: "testnet" | "public";
}

export interface TrustedSourcePatch {
  name?: string;
  issuerId?: string;
}

export interface TrustedSourceTest {
  source: TrustedSource;
  eligible: boolean;
  testedAt: string;
}

export interface TrustedSourceHistoryEvent {
  id: string;
  action: "CREATE" | "UPDATE" | "DISABLE" | "TEST";
  version: number;
  occurredAt: string;
}

export interface TrustedSourceHistory {
  organizationId: string;
  sourceId: string;
  events: Array<TrustedSourceHistoryEvent>;
}

export interface WalletRotationProof {
  intentId: string;
  network: "testnet" | "public";
  walletAddress: string;
  role: "current" | "replacement";
  challengeId: string;
  expiresAt: string;
  verified: true;
}

export interface WalletRotationIntent {
  id: string;
  previousAddress: string;
  newAddress: string;
  network: "testnet" | "public";
  status: "PENDING" | "READY" | "COMPLETED" | "CANCELLED" | "EXPIRED";
  version: number;
  expiresAt: string;
  completedAt: string | null;
  currentProof: WalletRotationProof | null;
  replacementProof: WalletRotationProof | null;
}

export interface WalletRotationRecovery {
  intent: WalletRotationIntent | null;
}

export interface WalletRotationCreate {
  newAddress: string;
  network: "testnet" | "public";
}

export interface WalletRotationChallengeRequest {
  role: "current" | "replacement";
}

export interface WalletRotationChallenge {
  id: string;
  intentId: string;
  network: "testnet" | "public";
  walletAddress: string;
  role: "current" | "replacement";
  message: string;
  expiresAt: string;
}

export interface WalletRotationProofRequest {
  role: "current" | "replacement";
  challengeId: string;
  signature: string;
  network: "testnet" | "public";
}

export interface ArchivalBlocker {
  kind: "ACTIVE_ISSUER" | "ACTIVE_WEBHOOK" | "PENDING_APPROVAL" | "ACTIVE_API_KEY";
  id: string;
  label: string;
}

export interface OrganizationExportJob {
  id: string;
  organizationId: string;
  status: "QUEUED" | "PROCESSING" | "READY" | "FAILED" | "EXPIRED" | "CANCELLED";
  version: number;
  progressPercent: number;
  stage: string | null;
  requestedAt: string;
  updatedAt: string;
  readyAt: string | null;
  expiresAt: string | null;
  cancelledAt: string | null;
  failureReason: string | null;
  auditRef: string;
}

export interface OrganizationExportDownload {
  exportId: string;
  organizationId: string;
  downloadUrl: string;
  expiresAt: string;
  sha256: string;
  contentType: string;
  byteSize: number;
  auditRef: string;
}

export interface OrganizationStepUpState {
  grantId: string;
  organizationId: string;
  action: "organization.archive";
  verifiedAt: string;
  expiresAt: string;
  auditRef: string;
}

export interface OrganizationStepUpChallenge {
  id: string;
  organizationId: string;
  action: "organization.archive";
  walletAddress: string;
  network: "testnet" | "public";
  message: string;
  expiresAt: string;
}

export interface OrganizationStepUpVerifyRequest {
  challengeId: string;
  signature: string;
  network: "testnet" | "public";
}

export interface OrganizationArchivalPreflight {
  organizationId: string;
  organizationVersion: number;
  eligible: boolean;
  blockers: Array<ArchivalBlocker>;
  latestExport: OrganizationExportJob | null;
  stepUp: OrganizationStepUpState | null;
  retentionDays: number;
  auditRef: string;
  checkedAt: string;
}

export interface OrganizationArchiveRequest {
  exportJobId: string;
  stepUpGrantId: string;
  typedConfirmation: string;
}

export interface OrganizationArchiveResult {
  organization: Organization;
  auditRef: string;
  archivedAt: string;
}

export interface ProofLineageNode {
  proofId: string;
  issuerId: string;
  type: "MINIMUM_INCOME" | "PAYMENT_RECEIPT" | "RECURRING_INCOME";
  linkedAt: string;
  immutable: boolean;
}

export interface ProofRenewalIntent {
  id: string;
  tenantId: string;
  network: "testnet" | "public";
  predecessorId: string;
  predecessorType: "MINIMUM_INCOME" | "PAYMENT_RECEIPT" | "RECURRING_INCOME";
  status: "OPEN" | "COMPLETED" | "CANCELLED" | "EXPIRED";
  version: number;
  expiresAt: string;
  createdAt: string;
  completedAt: string | null;
  cancelledAt: string | null;
  successorId: string | null;
  auditRef: string;
}

export interface ProofLineageRecord {
  proofId: string;
  tenantId: string;
  network: "testnet" | "public";
  version: number;
  predecessor: ProofLineageNode | null;
  successor: ProofLineageNode | null;
  activeIntent: ProofRenewalIntent | null;
  auditRef: string;
}

export interface ProofRenewalIntentRequest {
  tenantId: string;
  network: "testnet" | "public";
  predecessorType: "MINIMUM_INCOME" | "PAYMENT_RECEIPT" | "RECURRING_INCOME";
}

export interface ProofRenewalCompleteRequest {
  tenantId: string;
  network: "testnet" | "public";
  successorId: string;
  successorType: "MINIMUM_INCOME" | "PAYMENT_RECEIPT" | "RECURRING_INCOME";
}

export interface ActivationAcknowledger {
  acknowledgerId: string;
  role: "ISSUER" | "SUBJECT" | "ORGANIZATION_ADMIN" | "WITNESS";
  label: string;
}

export interface ActivationCommitment {
  acknowledgerId: string;
  proofId: string;
  network: "testnet" | "public";
  commitmentHash: string;
  committedAt: string;
}

export interface ProofActivationAcknowledgementEvidence {
  proofId: string;
  network: "testnet" | "public";
  requiredThreshold: number;
  requiredAcknowledgers: Array<ActivationAcknowledger>;
  commitments: Array<ActivationCommitment>;
  activatesAt: string;
  activationDeadlineAt: string | null;
  observedAt: string;
  staleAfter: string;
  auditRef: string;
}

export interface PrivacyRequestTimelineEvent {
  id: string;
  status: "SUBMITTED" | "IDENTITY_CONFIRMED" | "IN_REVIEW" | "PROCESSING" | "READY" | "COMPLETED" | "PARTIALLY_COMPLETED" | "REJECTED" | "EXPIRED" | "CANCELLED";
  occurredAt: string;
  summary: string;
}

export interface PrivacyRequestRecord {
  id: string;
  userId: string;
  type: "ACCESS" | "CORRECTION" | "EXPORT" | "RESTRICTION" | "DELETION";
  status: "SUBMITTED" | "IDENTITY_CONFIRMED" | "IN_REVIEW" | "PROCESSING" | "READY" | "COMPLETED" | "PARTIALLY_COMPLETED" | "REJECTED" | "EXPIRED" | "CANCELLED";
  submittedAt: string;
  dueAt: string;
  updatedAt: string;
  resultAvailable: boolean;
  resultExpiresAt: string | null;
  immutableLedgerScopeNote: string | null;
  timeline: Array<PrivacyRequestTimelineEvent>;
  auditRef: string;
}

export interface PrivacyIdentityConfirmation {
  grantId: string;
  userId: string;
  verifiedAt: string;
  expiresAt: string;
  auditRef: string;
}

export interface PrivacyIdentityChallenge {
  id: string;
  userId: string;
  walletAddress: string;
  network: "testnet" | "public";
  message: string;
  expiresAt: string;
}

export interface PrivacyIdentityVerifyRequest {
  challengeId: string;
  signature: string;
  network: "testnet" | "public";
}

export interface CreatePrivacyRequestInput {
  type: "ACCESS" | "CORRECTION" | "EXPORT" | "RESTRICTION" | "DELETION";
  details: string;
  acknowledgedImmutableLedger: boolean;
}

export interface PrivacyRequestListResponse {
  userId: string;
  requests: Array<PrivacyRequestRecord>;
  identityConfirmation: PrivacyIdentityConfirmation | null;
  auditRef: string;
}

export interface PrivacyResultRetrievalRequest {
  identityGrantId: string;
}

export interface PrivacyRequestResult {
  requestId: string;
  userId: string;
  downloadUrl: string | null;
  expiresAt: string;
  sha256: string | null;
  summary: string;
  auditRef: string;
}

export interface SecurityIncidentTimelineEvent {
  id: string;
  at: string;
  actor: string;
  kind: "reported" | "triaged" | "containment" | "evidence" | "communication" | "status" | "closure";
  summary: string;
  referenceId: string | null;
}

export interface SecurityIncidentContainmentAction {
  id: string;
  label: string;
  status: "pending" | "applied" | "failed";
  updatedAt: string;
}

export interface SecurityIncidentEvidence {
  id: string;
  kind: "log" | "screenshot" | "transaction" | "identity" | "key" | "network" | "other";
  sensitivity: "public" | "internal" | "restricted";
  label: string;
  reference: string | null;
  collectedAt: string;
}

export interface SecurityIncidentCommunication {
  status: "pending" | "drafted" | "published" | "updated" | "closed";
  updatedAt: string;
  reference: string | null;
}

export interface SecurityIncidentClosureReview {
  state: "not-started" | "in-review" | "approved" | "rejected";
  reviewerLabel: string | null;
  reviewedAt: string | null;
}

export interface SecurityIncident {
  id: string;
  title: string;
  severity: "SEV1" | "SEV2" | "SEV3" | "SEV4";
  status: "open" | "investigating" | "contained" | "monitoring" | "resolved" | "closed";
  version: number;
  ownerId: string;
  ownerLabel: string;
  teamLabel: string;
  openedAt: string;
  updatedAt: string;
  timeline: Array<SecurityIncidentTimelineEvent>;
  containmentActions: Array<SecurityIncidentContainmentAction>;
  evidence: Array<SecurityIncidentEvidence>;
  communication: SecurityIncidentCommunication;
  closureReview: SecurityIncidentClosureReview;
  authorizedActions: Array<"acknowledge" | "contain" | "monitor" | "resolve" | "close">;
}

export interface SecurityIncidentReport {
  incidents: Array<SecurityIncident>;
  nextCursor: string | null;
}

export interface SecurityIncidentTransitionRequest {
  action: "acknowledge" | "contain" | "monitor" | "resolve" | "close";
  expectedVersion: number;
}

export interface SecurityIncidentTransitionResult {
  transitionId: string;
  incident: SecurityIncident;
}
