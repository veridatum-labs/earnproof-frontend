import type { GrantV1 } from './step-up-challenge';

export class StepUpGrantManager {
  private grants = new Map<string, GrantV1>();

  issueGrant(challengeId: string, action: string, scope: string, expiresAt: number): string {
    const grantId = crypto.randomUUID();
    this.grants.set(grantId, {
      id: grantId,
      challengeId,
      action,
      scope,
      expiresAt,
    });
    return grantId;
  }

  redeemGrant(grantId: string, action: string, challengeId: string): boolean {
    const grant = this.grants.get(grantId);
    if (!grant) return false;

    // Exact match required
    if (grant.action !== action || grant.challengeId !== challengeId) {
      return false;
    }

    // Check expiry (with 30s clock skew tolerance)
    const now = Date.now();
    if (now > grant.expiresAt + 30 * 1000) {
      this.grants.delete(grantId);
      return false;
    }

    // Grant redeemed successfully, remove it
    this.grants.delete(grantId);
    return true;
  }

  expireGrant(grantId: string): void {
    this.grants.delete(grantId);
  }

  clear(): void {
    this.grants.clear();
  }
}

export const stepUpGrantManager = new StepUpGrantManager();
