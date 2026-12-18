import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { DeliveryDiagnostics } from './delivery-diagnostics';

const mockAttempts = [
  {
    id: 'att-1',
    channel: 'email' as const,
    reasonCode: 'invalid_address',
    suppressed: false,
    retryEligible: true,
    timestamp: Date.now() - 10 * 60 * 1000,
    maskedRecipient: 'user***@example.com',
  },
  {
    id: 'att-2',
    channel: 'sms' as const,
    reasonCode: 'rate_limited',
    suppressed: true,
    retryEligible: false,
    timestamp: Date.now() - 5 * 60 * 1000,
    maskedRecipient: '***-1234',
  },
];

describe('DeliveryDiagnostics', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  it('renders loading state initially', () => {
    (global.fetch as jest.Mock).mockImplementation(() => new Promise(() => {}));
    render(<DeliveryDiagnostics />);
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it('renders delivery attempts table', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockAttempts,
    });

    render(<DeliveryDiagnostics />);

    await waitFor(() => {
      expect(screen.getByText('email')).toBeInTheDocument();
      expect(screen.getByText('sms')).toBeInTheDocument();
    });
  });

  it('translates reason codes to human-readable labels', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockAttempts,
    });

    render(<DeliveryDiagnostics />);

    await waitFor(() => {
      expect(screen.getByText('Invalid recipient address')).toBeInTheDocument();
      expect(screen.getByText('Too many delivery attempts')).toBeInTheDocument();
    });
  });

  it('shows masked recipient addresses', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockAttempts,
    });

    render(<DeliveryDiagnostics />);

    await waitFor(() => {
      expect(screen.getByText('user***@example.com')).toBeInTheDocument();
      expect(screen.getByText('***-1234')).toBeInTheDocument();
    });
  });

  it('shows stale indicator for old data', async () => {
    jest.useFakeTimers();
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockAttempts,
    });

    render(<DeliveryDiagnostics />);

    // Advance time by 61 minutes
    jest.advanceTimersByTime(61 * 60 * 1000);

    await waitFor(() => {
      expect(screen.getByText(/minutes old/i)).toBeInTheDocument();
    });

    jest.useRealTimers();
  });

  it('enables retry only for eligible attempts', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockAttempts,
    });

    render(<DeliveryDiagnostics />);

    await waitFor(() => {
      const retryButtons = screen.getAllByText('Retry');
      expect(retryButtons).toHaveLength(1); // Only att-1 is retryEligible
    });
  });

  it('shows error on fetch failure', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 500,
    });

    render(<DeliveryDiagnostics />);

    await waitFor(() => {
      expect(screen.getByText(/failed to load/i)).toBeInTheDocument();
    });
  });

  it('renders with correct semantic structure', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockAttempts,
    });

    const { container } = render(<DeliveryDiagnostics />);

    await waitFor(() => {
      expect(container.querySelector('table')).toBeInTheDocument();
      expect(container.querySelector('thead')).toBeInTheDocument();
      expect(container.querySelector('tbody')).toBeInTheDocument();
    });
  });
});
