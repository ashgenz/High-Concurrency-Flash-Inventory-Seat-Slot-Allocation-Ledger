// Coldplay booking flow against a fake backend that follows the real API contract.
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ColdplayPage from '../ColdplayPage';

let calls;
let holds;
let payKeys;
const reply = (status, body) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) });

beforeEach(() => {
  calls = [];
  holds = [];
  payKeys = [];
  vi.stubGlobal('fetch', vi.fn(async (url, { method = 'GET', headers = {}, body } = {}) => {
    const path = url.split('?')[0];
    calls.push(`${method} ${path}`);
    if (path.endsWith('/seats')) return reply(200, []);
    if (path.endsWith('/slots/1')) return reply(200, { id: 1, title: 'Coldplay', availableCount: 100, unitPrice: 12000 });
    if (path.endsWith('/holds') && method === 'GET') return reply(200, holds);
    if (path.endsWith('/holds')) {
      holds = [{ holdId: 5, slotId: 1, status: 'HELD', quantity: 1, seatIds: [], expiresAt: new Date(Date.now() + 120000).toISOString() }];
      return reply(201, holds[0]);
    }
    if (path.endsWith('/payments')) {
      payKeys.push(headers['Idempotency-Key']);
      return JSON.parse(body).upiId.startsWith('fail')
        ? reply(200, { status: 'FAILED', failureReason: 'UPI payment failed' })
        : reply(200, { status: 'SUCCESS', bookingId: 'BK-5', gatewayRef: 'PAY-5', amount: 12000 });
    }
    return reply(200, {});
  }));
});
afterEach(() => vi.unstubAllGlobals());

const click = (name) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
const openPage = () => act(async () => { render(<MemoryRouter><ColdplayPage /></MemoryRouter>); });
const payWith = async (upi) => {
  fireEvent.change(screen.getByPlaceholderText(/UPI ID/), { target: { value: upi } });
  await act(async () => { fireEvent.submit(screen.getByPlaceholderText(/UPI ID/).closest('form')); });
};

describe('Coldplay hold and payment', () => {
  it('tickets are booked only by a successful payment', async () => {
    await openPage();
    await click('Hold tickets');
    expect(screen.getByText('Time remaining')).toBeInTheDocument();
    await click('Confirm booking');
    expect(calls.some((c) => c.endsWith('/confirm'))).toBe(false);

    await click(/^Pay/);
    await click('UPI');
    await payWith('fail@upi');
    expect(screen.getByRole('alert')).toHaveTextContent('UPI payment failed');

    await payWith('demo@upi');
    expect(screen.getByRole('heading', { name: 'Payment successful' })).toBeInTheDocument();
    expect(new Set(payKeys).size).toBe(2);
  });

  it('shows an active hold with its timer when the page is reopened', async () => {
    holds = [{ holdId: 5, slotId: 1, status: 'HELD', quantity: 2, seatIds: [], expiresAt: new Date(Date.now() + 60000).toISOString() }];
    await openPage();
    expect(screen.getByText('2 ticket(s) held')).toBeInTheDocument();
    expect(screen.getByText(/^0[01]:\d\d$/)).toBeInTheDocument();
  });
});
