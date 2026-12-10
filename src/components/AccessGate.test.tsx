import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AccessGate } from './AccessGate';

describe('AccessGate', () => {
  it('first visit: no way back, just a code', () => {
    render(<AccessGate error={null} loading={false} onSubmit={vi.fn()} />);
    expect(screen.getByText('This preview is invite-only')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
  });

  it('changing code: submits the new one, or cancels back to the current one', () => {
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    render(<AccessGate error={null} loading={false} onSubmit={onSubmit} onCancel={onCancel} />);
    expect(screen.getByText('Enter a new access code')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Access code'), { target: { value: ' NEW-CODE ' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    expect(onSubmit).toHaveBeenCalledWith('NEW-CODE');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
  });
});
