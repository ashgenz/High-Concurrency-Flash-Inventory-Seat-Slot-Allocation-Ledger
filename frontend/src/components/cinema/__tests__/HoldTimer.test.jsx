import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import HoldTimer from '../HoldTimer';

describe('HoldTimer', () => {
  it('renders nothing when no seats are held', () => {
    const { container } = render(<HoldTimer phase="NONE" secondsLeft={0} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('counts down the 2-minute hold', () => {
    render(<HoldTimer phase="HELD" secondsLeft={102} retried={false} />);

    expect(screen.getByRole('timer')).toHaveTextContent('01:42');
    expect(screen.getByText('Seats held for you')).toBeInTheDocument();
    expect(screen.getByText(/HELD · 2 min hold/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Retry/ })).not.toBeInTheDocument();
  });

  it('offers one retry during the 20-second grace period', () => {
    const onRetry = vi.fn();
    const { rerender } = render(<HoldTimer phase="GRACE" secondsLeft={12} retried={false} onRetry={onRetry} />);

    expect(screen.getByText(/last chance/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(<HoldTimer phase="GRACE" secondsLeft={10} retried onRetry={onRetry} />);
    expect(screen.queryByRole('button', { name: /Retry/ })).not.toBeInTheDocument();
  });
});
