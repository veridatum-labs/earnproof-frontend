'use client';

import { useEffect, useRef, useState } from 'react';
import { useStepUpAuth } from '@/lib/auth/hooks';
import type { ChallengeV1 } from '@/lib/auth/step-up-challenge';

export interface StepUpDialogProps {
  isOpen: boolean;
  action: string;
  onClose: () => void;
  onSuccess: (grant: string) => void;
}

export function StepUpDialog({ isOpen, action, onClose, onSuccess }: StepUpDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [authResponse, setAuthResponse] = useState<unknown>(null);
  const [submitError, setSubmitError] = useState<string>('');
  const [isExpired, setIsExpired] = useState(false);
  const expiryTimerRef = useRef<NodeJS.Timeout>();

  const { challenge, isLoading, error, fetchChallenge, submitGrant } = useStepUpAuth({
    action,
    onError: (err) => setSubmitError(err),
    onSuccess,
  });

  useEffect(() => {
    if (isOpen && !challenge && !isLoading) {
      fetchChallenge();
    }
  }, [isOpen, challenge, isLoading, fetchChallenge]);

  useEffect(() => {
    if (challenge) {
      const timeUntilExpiry = challenge.expiresAt - Date.now();
      if (timeUntilExpiry > 0) {
        expiryTimerRef.current = setTimeout(() => {
          setIsExpired(true);
        }, timeUntilExpiry);
      } else {
        setIsExpired(true);
      }
    }

    return () => {
      if (expiryTimerRef.current) clearTimeout(expiryTimerRef.current);
    };
  }, [challenge]);

  useEffect(() => {
    if (isOpen && dialogRef.current && !dialogRef.current.open) {
      dialogRef.current.showModal();
    } else if (!isOpen && dialogRef.current && dialogRef.current.open) {
      dialogRef.current.close();
    }
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isExpired || !challenge) return;

    // In real implementation, authResponse would come from passkey/TOTP/password
    const success = await submitGrant(authResponse);
    if (success) {
      handleClose();
    }
  };

  const handleClose = () => {
    setAuthResponse(null);
    setSubmitError('');
    setIsExpired(false);
    if (expiryTimerRef.current) clearTimeout(expiryTimerRef.current);
    onClose();
  };

  if (!isOpen) return null;

  const statusMessage = isExpired ? 'Challenge expired. Please try again.' : error || submitError;

  return (
    <dialog
      ref={dialogRef}
      className="w-full max-w-sm rounded-lg border border-white/10 bg-slate-900 p-6 backdrop:bg-black/50"
      role="alertdialog"
      aria-labelledby="dialog-title"
      aria-describedby="dialog-description"
      onKeyDown={(e) => e.key === 'Escape' && handleClose()}
    >
      <h2 id="dialog-title" className="text-lg font-semibold text-white">
        Verify Your Identity
      </h2>
      <p id="dialog-description" className="mt-2 text-sm text-slate-300">
        Action: <strong>{action}</strong>
      </p>

      {challenge && (
        <div className="mt-4 space-y-3 rounded bg-white/5 p-3">
          <div>
            <span className="text-xs text-slate-400">Method:</span>
            <p className="text-sm text-slate-200">{challenge.method}</p>
          </div>
          <div>
            <span className="text-xs text-slate-400">Scope:</span>
            <p className="text-sm text-slate-200">{challenge.scope}</p>
          </div>
          <div>
            <span className="text-xs text-slate-400">Expires at:</span>
            <p className="text-sm text-slate-200">
              {new Date(challenge.expiresAt).toLocaleTimeString()}
            </p>
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="mt-4 rounded bg-red-500/10 p-3">
          <p className="text-sm text-red-200">{statusMessage}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 flex gap-3">
        <button
          type="button"
          onClick={handleClose}
          className="flex-1 rounded px-4 py-2 text-sm font-medium text-slate-300 hover:bg-white/10"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isLoading || isExpired || !challenge}
          className="flex-1 rounded bg-cyan-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {isLoading ? 'Loading...' : 'Verify'}
        </button>
      </form>
    </dialog>
  );
}
