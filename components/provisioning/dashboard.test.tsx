import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { ProvisioningDashboard } from './dashboard';

const mockStatus = {
  connection: {
    health: 'healthy' as const,
    lastSyncAt: Date.now() - 5 * 60 * 1000,
    lastSuccessSyncAt: Date.now() - 5 * 60 * 1000,
  },
  outcomes: {
    usersCreated: 10,
    usersUpdated: 5,
    usersDeactivated: 2,
    usersSkipped: 1,
    usersFailed: 0,
  },
  resyncInProgress: false,
};

describe('ProvisioningDashboard', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  it('renders loading state initially', () => {
    (global.fetch as jest.Mock).mockImplementation(() => new Promise(() => {}));
    render(<ProvisioningDashboard />);
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it('displays healthy status', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockStatus,
    });

    render(<ProvisioningDashboard />);

    await waitFor(() => {
      expect(screen.getByText('Connected and syncing')).toBeInTheDocument();
    });
  });

  it('displays all outcome metrics', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockStatus,
    });

    render(<ProvisioningDashboard />);

    await waitFor(() => {
      expect(screen.getByText('10')).toBeInTheDocument(); // Users Created
      expect(screen.getByText('5')).toBeInTheDocument();  // Users Updated
      expect(screen.getByText('2')).toBeInTheDocument();  // Users Deactivated
      expect(screen.getByText('1')).toBeInTheDocument();  // Users Skipped
      expect(screen.getByText('0')).toBeInTheDocument();  // Users Failed
    });
  });

  it('shows resync button when not in progress', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockStatus,
    });

    render(<ProvisioningDashboard />);

    await waitFor(() => {
      const button = screen.getByRole('button', { name: /request resync/i });
      expect(button).not.toBeDisabled();
    });
  });

  it('disables resync button when in progress', async () => {
    const inProgressStatus = { ...mockStatus, resyncInProgress: true };
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => inProgressStatus,
    });

    render(<ProvisioningDashboard />);

    await waitFor(() => {
      const button = screen.getByRole('button', { name: /sync in progress/i });
      expect(button).toBeDisabled();
    });
  });

  it('shows resync confirmation dialog', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockStatus,
    });

    render(<ProvisioningDashboard />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /request resync/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /request resync/i }));

    expect(screen.getByText(/restart the sync process/i)).toBeInTheDocument();
  });

  it('handles unauthorized error', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 403,
    });

    render(<ProvisioningDashboard />);

    await waitFor(() => {
      expect(screen.getByText(/do not have permission/i)).toBeInTheDocument();
    });
  });

  it('shows stale indicator for old data', async () => {
    jest.useFakeTimers();
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockStatus,
    });

    render(<ProvisioningDashboard />);

    // Advance time by 16 minutes
    jest.advanceTimersByTime(16 * 60 * 1000);

    await waitFor(() => {
      expect(screen.getByText(/minutes old/i)).toBeInTheDocument();
    });

    jest.useRealTimers();
  });

  it('renders with correct semantic structure', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockStatus,
    });

    const { container } = render(<ProvisioningDashboard />);

    await waitFor(() => {
      expect(container.querySelector('section')).toBeInTheDocument();
    });
  });
});
