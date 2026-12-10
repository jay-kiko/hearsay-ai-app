import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { History } from './History';
import * as api from '../api';

const REPORT = { jobId: 'j1', createdAt: '2026-12-09T02:15:00+00:00', brand: 'Resorts World Sentosa', industry: 'Integrated Resorts',
  market: 'Singapore', personas: 5, visibilityScore: 72 };

describe('History', () => {
  beforeEach(() => vi.restoreAllMocks());

  it("lists the code's saved reports and opens one", async () => {
    const list = vi.spyOn(api, 'listReports').mockResolvedValue([REPORT]);
    const onOpen = vi.fn().mockResolvedValue(undefined);
    render(<History accessCode="AAAA-BBBB" viewOnly={false} onOpen={onOpen} onGoHome={() => {}} />);
    expect(list).toHaveBeenCalledWith('AAAA-BBBB');
    expect(await screen.findByText('Resorts World Sentosa')).toBeInTheDocument();
    expect(screen.getByText('72')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open the Resorts World Sentosa report' }));
    expect(onOpen).toHaveBeenCalledWith('j1');
    expect(screen.getByRole('button', { name: '+ New Analysis' })).toBeInTheDocument();
  });

  it('with a used-up code: says so, still opens reports, offers no new analysis', async () => {
    vi.spyOn(api, 'listReports').mockResolvedValue([REPORT]);
    render(<History accessCode="AAAA-BBBB" viewOnly onOpen={vi.fn().mockResolvedValue(undefined)} onGoHome={() => {}} />);
    expect(await screen.findByText(/has no runs left/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open the/ })).toBeEnabled();
    expect(screen.queryByRole('button', { name: '+ New Analysis' })).not.toBeInTheDocument();
  });

  it('with a used-up code: offers to enter a new one', async () => {
    vi.spyOn(api, 'listReports').mockResolvedValue([]);
    const onChangeCode = vi.fn();
    render(<History accessCode="AAAA-BBBB" viewOnly onOpen={vi.fn()} onGoHome={() => {}} onChangeCode={onChangeCode} />);
    fireEvent.click(screen.getByRole('button', { name: 'Enter a new code' }));
    expect(onChangeCode).toHaveBeenCalled();
  });

  it('shows an empty state, and errors from opening a report', async () => {
    vi.spyOn(api, 'listReports').mockResolvedValue([]);
    const { unmount } = render(<History accessCode="C" viewOnly={false} onOpen={vi.fn()} onGoHome={() => {}} />);
    expect(await screen.findByText(/No reports yet/)).toBeInTheDocument();
    unmount();
    vi.spyOn(api, 'listReports').mockResolvedValue([REPORT]);
    render(<History accessCode="C" viewOnly={false} onOpen={vi.fn().mockRejectedValue(new Error('Report not found'))} onGoHome={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /Open the/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Report not found');
  });
});
