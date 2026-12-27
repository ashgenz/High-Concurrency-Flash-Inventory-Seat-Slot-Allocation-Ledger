import { useState, useEffect, useCallback } from 'react';

const STORAGE_KEY = 'flashledger_cinema_bookings_v1';

export function readLocalCinemaBookings(poolId) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return poolId ? list.filter((b) => !b.poolId || b.poolId === poolId) : list;
  } catch {
    return [];
  }
}

export function saveCinemaBooking(booking) {
  try {
    const existing = readLocalCinemaBookings();
    const id = booking.bookingId || booking.paymentId || `BK-${Date.now()}`;
    const entry = {
      id,
      poolId: booking.poolId || 'cinema-hall-1',
      movieTitle: booking.movieTitle || 'Interstellar Rush',
      seats: Array.isArray(booking.seats) ? booking.seats : [],
      tiers: Array.isArray(booking.tiers) ? booking.tiers : [],
      total: Number(booking.total || booking.amount || 0),
      status: booking.status || 'CONFIRMED',
      bookedAt: booking.bookedAt || new Date().toISOString(),
    };
    const next = [entry, ...existing.filter((b) => b.id !== id)];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return entry;
  } catch {
    return booking;
  }
}

export function usePastBookings(poolId = 'cinema-hall-1', userId = null) {
  const [bookings, setBookings] = useState(() => readLocalCinemaBookings(poolId));
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    const local = readLocalCinemaBookings(poolId);
    try {
      const params = new URLSearchParams();
      if (poolId) params.set('poolId', poolId);
      if (userId) params.set('userId', userId);
      const res = await fetch(`/api/bookings?${params.toString()}`);
      if (!res.ok) throw new Error('API unavailable');
      const data = await res.json();
      const apiList = Array.isArray(data) ? data : Array.isArray(data?.bookings) ? data.bookings : [];
      if (apiList.length > 0) {
        const merged = [...apiList];
        for (const item of local) {
          if (!merged.some((m) => (m.id || m.bookingId || m.paymentId) === item.id)) {
            merged.push(item);
          }
        }
        setBookings(merged);
      } else {
        setBookings(local);
      }
    } catch {
      setBookings(local);
    } finally {
      setLoading(false);
    }
  }, [poolId, userId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { bookings, loading, refresh };
}
