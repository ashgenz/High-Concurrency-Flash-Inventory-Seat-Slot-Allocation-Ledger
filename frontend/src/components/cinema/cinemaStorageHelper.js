export function clearLocalCinemaBookings(storageKey = 'flashledger_cinema_bookings_v1') {
  try {
    localStorage.removeItem(storageKey);
  } catch {
    // ignore storage errors in restricted contexts
  }
}
