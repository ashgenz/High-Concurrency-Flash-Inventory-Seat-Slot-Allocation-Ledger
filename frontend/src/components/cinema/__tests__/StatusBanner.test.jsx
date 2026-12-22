import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import StatusBanner from '../StatusBanner';

describe('StatusBanner', () => {
  it('renders nothing without a notice', () => {
    const { container } = render(<StatusBanner notice={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the seat-taken message without an action', () => {
    render(<StatusBanner notice={{ kind: 'SEAT_TAKEN', tone: 'error', text: 'Seat E5 was just taken by another user.' }} />);

    expect(screen.getByRole('status')).toHaveTextContent('Seat E5 was just taken');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('lets the user pick seats again after the hold expired', () => {
    const onPickAgain = vi.fn();
    render(<StatusBanner notice={{ kind: 'EXPIRED', tone: 'error', text: 'Hold expired.' }} onPickAgain={onPickAgain} />);

    fireEvent.click(screen.getByRole('button', { name: 'Pick seats again' }));
    expect(onPickAgain).toHaveBeenCalledTimes(1);
  });
});
