// Cinema booking flow against a fake backend that follows the real API contract.
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CinemaPage from '../../../pages/CinemaPage';

let seats;
let holds;
let calls;
let payResult;
const reply = (status, body) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) });
const posts = (end) => calls.filter((c) => c.startsWith('POST') && c.endsWith(end)).length;
const newHold = (seatIds) => ({ holdId: 1, slotId: 2, status: 'HELD', seatIds, expiresAt: new Date(Date.now() + 120000).toISOString() });
const markSeats = (labels, status) => seats.forEach((s) => { if (labels.includes(s.label)) s.status = status; });

beforeEach(() => {
  calls = [];
  holds = [];
  payResult = { status: 'SUCCESS', bookingId: 'BK-1', gatewayRef: 'PAY-1', amount: 350 };
  seats = [
    { id: 11, label: 'D1', section: 'Gold', status: 'SOLD' },
    { id: 12, label: 'D2', section: 'Gold', status: 'AVAILABLE' },
  ];
  vi.stubGlobal('fetch', vi.fn(async (url, { method = 'GET', body } = {}) => {
    const path = url.split('?')[0];
    calls.push(`${method} ${path}`);
    if (path.endsWith('/seats')) return reply(200, seats);
    if (path.endsWith('/shards')) return reply(200, []);
    if (path.endsWith('/holds') && method === 'GET') return reply(200, holds);
    if (path.endsWith('/holds')) {
      const wanted = JSON.parse(body).seatIds;
      if (holds.length) return reply(429, { code: 'USER_HOLD_QUOTA_EXCEEDED', message: 'You already have 1 active hold(s)' });
      if (seats.some((s) => wanted.includes(s.label) && s.status !== 'AVAILABLE')) {
        return reply(409, { code: 'SEAT_UNAVAILABLE', message: 'Seat D2 is not available' });
      }
      holds = [newHold(wanted)];
      markSeats(wanted, 'HELD');
      return reply(201, holds[0]);
    }
    if (path.endsWith('/payments')) {
      if (payResult.status === 'SUCCESS') { markSeats(holds[0].seatIds, 'SOLD'); holds = []; }
      return reply(200, payResult);
    }
    if (path.endsWith('/release')) { markSeats(holds[0].seatIds, 'AVAILABLE'); holds = []; return reply(200, {}); }
    return reply(404, {});
  }));
});
afterEach(() => vi.unstubAllGlobals());

const openPage = async () => {
  render(<MemoryRouter><CinemaPage /></MemoryRouter>);
  await screen.findByRole('button', { name: /Seat D1, taken|Seat D1, sold/i });
};
const reserveD2 = async () => {
  fireEvent.click(screen.getByRole('button', { name: /Seat D2,/ }));
  await act(async () => { fireEvent.click(screen.getByText('Reserve seats')); });
};
const payWithUpi = async () => {
  fireEvent.change(screen.getByLabelText(/UPI ID/), { target: { value: 'demo@upi' } });
  '123456'.split('').forEach((d, i) => fireEvent.change(screen.getByLabelText(`OTP digit ${i + 1}`), { target: { value: d } }));
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Pay/ })); });
};

describe('Cinema hold and timer', () => {
  it('one Reserve click creates one hold and shows the timer', async () => {
    await openPage();
    expect(screen.queryByRole('timer')).toBeNull();
    await reserveD2();
    expect(await screen.findByRole('timer')).toHaveTextContent(/0[12]:\d\d/);
    expect(posts('/holds')).toBe(1);
  });

  it('shows the timer again when the page is reopened during a hold', async () => {
    holds = [newHold(['D2'])];
    markSeats(['D2'], 'HELD');
    render(<MemoryRouter><CinemaPage /></MemoryRouter>);
    expect(await screen.findByRole('timer')).toBeInTheDocument();
  });

  it('payment is sent once and the booking is confirmed', async () => {
    await openPage();
    await reserveD2();
    await payWithUpi();
    expect(await screen.findByText('Booking confirmed!')).toBeInTheDocument();
    expect(posts('/payments')).toBe(1);
    expect(screen.queryByRole('timer')).toBeNull();
    expect(screen.getAllByText('₹350').length).toBeGreaterThan(0);
  });

  it('a payment the backend rejects keeps the seats and the timer', async () => {
    payResult = { status: 'FAILED', failureReason: 'UPI payment failed' };
    await openPage();
    await reserveD2();
    await payWithUpi();
    await waitFor(() => expect(screen.getByRole('button', { name: /Retry payment/ })).toBeInTheDocument());
    expect(screen.getByRole('timer')).toBeInTheDocument();
    expect(screen.queryByText('Booking confirmed!')).toBeNull();
  });

  it('a seat taken by someone else shows no timer and turns unavailable', async () => {
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: /Seat D2,/ }));
    markSeats(['D2'], 'SOLD');
    await act(async () => { fireEvent.click(screen.getByText('Reserve seats')); });
    expect(screen.queryByRole('timer')).toBeNull();
    expect(screen.getByRole('button', { name: /Seat D2,/ })).not.toHaveAccessibleName(/free/);
  });
});
