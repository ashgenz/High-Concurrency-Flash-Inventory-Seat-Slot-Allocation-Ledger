import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import HoldTimer from '../HoldTimer';

describe('HoldTimer', () => {
  it('renders nothing when no seats are held', () => {
    const { container } = render(<HoldTimer phase="NONE" secondsLeft={0} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('counts down the 2-minute hold', () => {
    render(<HoldTimer phase="HELD" secondsLeft={102} />);

    expect(screen.getByRole('timer')).toHaveTextContent('01:42');
    expect(screen.getByText('Seats held for you')).toBeInTheDocument();
    expect(screen.getByText(/HELD · 2 min hold/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Retry/ })).not.toBeInTheDocument();
  });

  it('shows the 30 extra seconds as the last chance to pay', () => {
    render(<HoldTimer phase="GRACE" secondsLeft={12} />);

    expect(screen.getByRole('timer')).toHaveTextContent('00:12');
    expect(screen.getByText(/last chance/)).toBeInTheDocument();
    expect(screen.getByText(/30s ghost hold/)).toBeInTheDocument();
  });
});
