const BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'flashledger_jwt';
const USER_KEY = 'flashledger_user';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthSession(auth) {
  if (auth?.token) localStorage.setItem(TOKEN_KEY, auth.token);
  if (auth) {
    localStorage.setItem(
      USER_KEY,
      JSON.stringify({ userId: auth.userId, name: auth.name, email: auth.email, role: auth.role })
    );
  }
}

export function clearAuthSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function newIdempotencyKey(prefix = 'idem') {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? `${prefix}-${crypto.randomUUID()}`
    : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function request(path, { method = 'GET', body, headers = {}, idempotencyKey, keepalive } = {}) {
  const token = getToken();
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    ...(keepalive ? { keepalive } : {}), // lets the request finish while the page closes
  });

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }

  if (!res.ok) {
    const err = new Error(data?.message || data?.detail || `HTTP ${res.status}`);
    err.status = res.status;
    err.code = data?.code;
    err.problem = data;
    throw err;
  }
  return data;
}

export const api = {
  register: (payload) => request('/api/v1/auth/register', { method: 'POST', body: payload }),
  login: (payload) => request('/api/v1/auth/login', { method: 'POST', body: payload }),
  me: () => request('/api/v1/auth/me'),

  createSlot: (payload) => request('/api/v1/slots', { method: 'POST', body: payload }),
  listSlots: () => request('/api/v1/slots'),
  getSlot: (slotId) => request(`/api/v1/slots/${slotId}`),
  getSeats: (slotId) => request(`/api/v1/slots/${slotId}/seats`),
  getShards: (slotId) => request(`/api/v1/slots/${slotId}/shards`),

  createHold: (payload, idempotencyKey) =>
    request('/api/v1/allocations/holds', { method: 'POST', body: payload, idempotencyKey }),
  confirmHold: (holdId, idempotencyKey, userId) =>
    request(
      `/api/v1/allocations/holds/${holdId}/confirm${userId ? `?userId=${encodeURIComponent(userId)}` : ''}`,
      { method: 'POST', idempotencyKey }
    ),
  releaseHold: (holdId, userId) =>
    request(
      `/api/v1/allocations/holds/${holdId}/release${userId ? `?userId=${encodeURIComponent(userId)}` : ''}`,
      { method: 'POST', keepalive: true }
    ),
  extendHold: (holdId) => request(`/api/v1/allocations/holds/${holdId}/extend`, { method: 'POST' }),
  getHold: (holdId) => request(`/api/v1/allocations/holds/${holdId}`),
  activeHolds: (mine = true, userId) => {
    const params = new URLSearchParams({ mine: String(mine) });
    if (userId) params.set('userId', userId);
    return request(`/api/v1/allocations/holds?${params.toString()}`);
  },

  pay: (payload, idempotencyKey) =>
    request('/api/v1/payments', { method: 'POST', body: payload, idempotencyKey }),
  getBooking: (bookingId) => request(`/api/v1/bookings/${bookingId}`),

  paymentWebhook: (payload) => request('/api/v1/webhooks/payment', { method: 'POST', body: payload }),
  getLedger: (slotId) => request(`/api/v1/ledger?slotId=${encodeURIComponent(slotId)}`),
  getLedgerBalance: (slotId) => request(`/api/v1/ledger/balance?slotId=${encodeURIComponent(slotId)}`),
  runStressBurst: (payload) => request('/api/v1/stress/burst', { method: 'POST', body: payload }),
};

// Compatibility exports for HomePage / legacy callers
export async function fetchPoolState(slotId = import.meta.env.VITE_COLDPLAY_SLOT_ID || 1) {
  const [slot, shards, balance] = await Promise.all([
    api.getSlot(slotId),
    api.getShards(slotId).catch(() => []),
    api.getLedgerBalance(slotId).catch(() => null),
  ]);
  return { slot, shards, balance };
}

export const fetchSlots = api.listSlots;
export const fetchSlotSeats = api.getSeats;
export const fetchLedger = api.getLedger;
export const createAllocationHold = api.createHold;
export const confirmAllocationHold = api.confirmHold;
export const releaseAllocationHold = api.releaseHold;
export const submitPayment = api.pay;
export const runStressTest = api.runStressBurst;