import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { StepUpDialog } from './step-up-dialog';

const mockChallenge = {
  id: 'chal-123',
  action: 'revoke-sessions',
  method: 'passkey' as const,
  scope: 'account',
  expiresAt: Date.now() + 5 * 60 * 1000,
};

describe('StepUpDialog', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  it('renders dialog when isOpen is true', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockChallenge,
    });

    render(
      <StepUpDialog
        isOpen={true}
        action="revoke-sessions"
        onClose={jest.fn()}
        onSuccess={jest.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Verify Your Identity')).toBeInTheDocument();
    });
  });

  it('displays action, method, and scope from challenge', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockChallenge,
    });

    render(
      <StepUpDialog
        isOpen={true}
        action="revoke-sessions"
        onClose={jest.fn()}
        onSuccess={jest.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('revoke-sessions')).toBeInTheDocument();
      expect(screen.getByText('passkey')).toBeInTheDocument();
      expect(screen.getByText('account')).toBeInTheDocument();
    });
  });

  it('disables submit button while expired', async () => {
    const expiredChallenge = { ...mockChallenge, expiresAt: Date.now() - 1000 };
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => expiredChallenge,
    });

    render(
      <StepUpDialog
        isOpen={true}
        action="revoke-sessions"
        onClose={jest.fn()}
        onSuccess={jest.fn()}
      />
    );

    await waitFor(() => {
      const button = screen.getByRole('button', { name: /verify/i });
      expect(button).toBeDisabled();
    });
  });

  it('calls onClose when cancel is clicked', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockChallenge,
    });

    const onClose = jest.fn();
    render(
      <StepUpDialog
        isOpen={true}
        action="revoke-sessions"
        onClose={onClose}
        onSuccess={jest.fn()}
      />
    );

    const cancelButton = screen.getByRole('button', { name: /cancel/i });
    fireEvent.click(cancelButton);

    expect(onClose).toHaveBeenCalled();
  });

  it('closes on Escape key', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockChallenge,
    });

    const onClose = jest.fn();
    render(
      <StepUpDialog
        isOpen={true}
        action="revoke-sessions"
        onClose={onClose}
        onSuccess={jest.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    });

    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('shows error when challenge fetch fails', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 401,
    });

    render(
      <StepUpDialog
        isOpen={true}
        action="revoke-sessions"
        onClose={jest.fn()}
        onSuccess={jest.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/unauthorized/i)).toBeInTheDocument();
    });
  });

  it('has correct accessibility attributes', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockChallenge,
    });

    render(
      <StepUpDialog
        isOpen={true}
        action="revoke-sessions"
        onClose={jest.fn()}
        onSuccess={jest.fn()}
      />
    );

    await waitFor(() => {
      const dialog = screen.getByRole('alertdialog');
      expect(dialog).toHaveAttribute('aria-labelledby', 'dialog-title');
      expect(dialog).toHaveAttribute('aria-describedby', 'dialog-description');
    });
  });
});
