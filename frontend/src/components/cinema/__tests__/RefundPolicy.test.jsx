import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import RefundPolicy from '../RefundPolicy';

const hoursFromNow = (h) => new Date(Date.now() + h * 3_600_000).toISOString();

function activeRow() {
  return screen.getByText(/Applies now/).closest('li');
}

describe('RefundPolicy', () => {
  it('highlights 80% when the show is more than 24 hours away', () => {
    render(<RefundPolicy showTime={hoursFromNow(48)} />);
    expect(within(activeRow()).getByText('80%')).toBeInTheDocument();
  });

  it('highlights 75% between 1 and 24 hours before the show', () => {
    render(<RefundPolicy showTime={hoursFromNow(5)} />);
    expect(within(activeRow()).getByText('75%')).toBeInTheDocument();
  });

  it('highlights no refund in the last hour', () => {
    render(<RefundPolicy showTime={hoursFromNow(0.5)} />);
    expect(within(activeRow()).getByText('No refund')).toBeInTheDocument();
  });
});
