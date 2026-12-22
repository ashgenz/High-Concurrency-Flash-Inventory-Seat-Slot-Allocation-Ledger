import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import SeatGrid from '../SeatGrid';
import SeatLegend from '../SeatLegend';
import { SECTIONS } from '../cinemaLayout';

const states = { A1: 'sold', A2: 'held', E4: 'selected', E5: 'mine' };
const stateOf = (id) => states[id] || 'free';

describe('SeatGrid', () => {
  it('shows every seat with its state for screen readers', () => {
    render(<SeatGrid sections={SECTIONS} stateOf={stateOf} selectedCount={2} onToggle={() => {}} />);

    expect(screen.getAllByRole('button', { name: /^Seat / })).toHaveLength(76);
    expect(screen.getByRole('button', { name: 'Seat A1, sold' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Seat A2, held' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Seat E4, selected' })).toBeInTheDocument();
    expect(screen.getByText(/2 \/ 5 seats selected/)).toBeInTheDocument();
  });

  it('reports the clicked seat id', () => {
    const onToggle = vi.fn();
    render(<SeatGrid sections={SECTIONS} stateOf={stateOf} selectedCount={0} onToggle={onToggle} />);

    fireEvent.click(screen.getByRole('button', { name: 'Seat D7, free' }));

    expect(onToggle).toHaveBeenCalledWith('D7');
  });

  it('labels the three sections with prices', () => {
    render(<SeatGrid sections={SECTIONS} stateOf={stateOf} selectedCount={0} onToggle={() => {}} />);

    expect(screen.getByText(/Silver · Front/)).toBeInTheDocument();
    expect(screen.getByText(/Gold · Middle/)).toBeInTheDocument();
    expect(screen.getByText(/Recliner · Back/)).toBeInTheDocument();
  });
});

describe('SeatLegend', () => {
  it('explains the colours and live status', () => {
    const { rerender } = render(<SeatLegend connected />);
    ['Available', 'On hold', 'Taken', 'Selected by me'].forEach((label) =>
      expect(screen.getByText(label)).toBeInTheDocument()
    );
    expect(screen.getByText(/Live availability/)).toBeInTheDocument();

    rerender(<SeatLegend connected={false} />);
    expect(screen.getByText(/Connecting/)).toBeInTheDocument();
  });
});
