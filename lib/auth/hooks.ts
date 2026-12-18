import { useEffect, useRef, useState } from 'react';
import { stepUpGrantManager } from './step-up-grant-manager';
import type { ChallengeV1 } from './step-up-challenge';
import { validateChallenge } from './step-up-challenge';

interface UseStepUpAuthOptions {
  action: string;
  onSuccess?: (grant: string) => void;
  onError?: (error: string) => void;
}

export function useStepUpAuth({ action, onSuccess, onError }: UseStepUpAuthOptions) {
  const [challenge, setChallenge] = useState<ChallengeV1 | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string>('');
  const abortController = useRef<AbortController | null>(null);

  const fetchChallenge = async () => {
    setIsLoading(true);
    setError('');
    abortController.current = new AbortController();

    try {
      const response = await fetch('/api/auth/step-up-challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
        signal: abortController.current.signal,
      });

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new Error('Unauthorized');
        }
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();
      const validation = validateChallenge(data);

      if (!validation.valid) {
        throw new Error(validation.errors[0] || 'Invalid challenge');
      }

      if (validation.challenge?.action !== action) {
        throw new Error('Challenge action mismatch');
      }

      setChallenge(validation.challenge);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch challenge';
      setError(message);
      onError?.(message);
    } finally {
      setIsLoading(false);
    }
  };

  const submitGrant = async (authResponse: unknown) => {
    if (!challenge) {
      setError('No active challenge');
      return false;
    }

    try {
      const response = await fetch('/api/auth/step-up-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId: challenge.id, authResponse }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();
      const grantId = data.grantId;

      // Verify grant binding
      const redeemed = stepUpGrantManager.redeemGrant(grantId, action, challenge.id);
      if (!redeemed) {
        throw new Error('Grant validation failed');
      }

      onSuccess?.(grantId);
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to verify auth';
      setError(message);
      onError?.(message);
      return false;
    }
  };

  useEffect(() => {
    return () => {
      abortController.current?.abort();
      if (challenge) {
        // Clean up grant on unmount if not redeemed
        stepUpGrantManager.clear();
      }
    };
  }, [challenge]);

  return {
    challenge,
    isLoading,
    error,
    fetchChallenge,
    submitGrant,
  };
}
