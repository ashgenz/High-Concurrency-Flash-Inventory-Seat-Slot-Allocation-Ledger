import React, { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useGhostHold from '../useGhostHold';
import GhostHoldGuard from '../GhostHoldGuard';
import { api } from '../../../services/api';

const START = Date.parse('2026-12-23T10:00:00Z');
let onRelease;

function Page({ paying }) {
  const [hold, setHold] = useState({ id: 7, expiresAt: START + 120000 });
  const ghost = useGhostHold({
    holdId: hold?.id,
    expiresAt: hold?.expiresAt,
    paying,
    onExtended: (iso) => setHold((h) => ({ ...h, expiresAt: Date.parse(iso) })),
    onRelease: async () => { setHold(null); onRelease(); },
  });
  return (
    <div>
      <GhostHoldGuard {...ghost.guard} />
      <p data-testid="timer">{`${ghost.phase} ${ghost.secondsLeft}`}</p>
      <Link to="/other">Other page</Link>
    </div>
  );
}
const open = (props) =>
  render(
    <BrowserRouter>
      <Routes>
        <Route path="/hold" element={<Page {...props} />} />
        <Route path="*" element={<p>Other page content</p>} />
      </Routes>
    </BrowserRouter>
  );
const wait = async (seconds) => {
  for (let i = 0; i < seconds; i += 1) {
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); }); // one render per second, like a real page
  }
};
const setTab = (state) => act(async () => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
});
const timer = () => screen.getByTestId('timer').textContent;

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  onRelease = vi.fn();
  vi.spyOn(api, 'extendHold').mockResolvedValue({ expiresAt: new Date(START + 150000).toISOString() });
  window.history.replaceState(null, '', '/hold');
  document.title = 'FlashLedger';
});
afterEach(async () => {
  await setTab('visible');
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Ghost hold', () => {
  it('gives 30 extra seconds once when payment time ends', async () => {
    open();
    expect(timer()).toBe('HELD 120');
    await wait(121);
    expect(timer()).toBe('GRACE 29');
    await wait(30);
    expect(timer()).toBe('NONE 0');
    expect(api.extendHold).toHaveBeenCalledTimes(1);
  });

  it('releases the seats after 30 seconds in another tab', async () => {
    open();
    await setTab('hidden');
    await wait(10);
    expect(document.title).toBe('(20s) Seats on hold');
    expect(onRelease).not.toHaveBeenCalled();
    await wait(21);
    expect(onRelease).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toHaveTextContent('away for more than 30 seconds');
    expect(document.title).toBe('FlashLedger');
  });

  it('keeps the seats when the user comes back in time', async () => {
    open();
    await setTab('hidden');
    await wait(20);
    await setTab('visible');
    await wait(20);
    expect(onRelease).not.toHaveBeenCalled();
    expect(timer()).toBe('HELD 80');
    expect(document.title).toBe('FlashLedger');
  });

  it('does not release seats while a payment is running', async () => {
    open({ paying: true });
    await setTab('hidden');
    await wait(60);
    window.dispatchEvent(new Event('pagehide'));
    expect(onRelease).not.toHaveBeenCalled();
  });

  it('warns before closing or refreshing, then releases straight away', () => {
    open();
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(onRelease).not.toHaveBeenCalled();
    act(() => { window.dispatchEvent(new Event('pagehide')); });
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it('asks before opening another page: Stay keeps the seats, Leave releases them', async () => {
    open();
    fireEvent.click(screen.getByText('Other page'));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('You have seats on hold');
    fireEvent.click(screen.getByText('Stay'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(onRelease).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Other page'));
    await act(async () => { fireEvent.click(screen.getByText('Leave and release')); });
    expect(onRelease).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Other page content')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/other');
  });

  it('the Back button asks first and stays on the page', async () => {
    open();
    vi.useRealTimers();
    await act(async () => { window.history.back(); await new Promise((r) => setTimeout(r, 50)); });
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/hold');
    expect(onRelease).not.toHaveBeenCalled();
  });
});
