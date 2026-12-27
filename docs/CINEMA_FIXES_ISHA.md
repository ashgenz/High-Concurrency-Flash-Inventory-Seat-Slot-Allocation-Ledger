# Cinema Page Fixes (Isha)

- `useMultiTierSelection.js` & `TicketTypeSelector.jsx`: multi-tier toggle state while preserving single-select props.
- `usePastBookings.js` & `PastBookingsPanel.jsx`: fetches `/api/bookings` with `localStorage` fallback (`flashledger_cinema_bookings_v1`).
- `cinemaStorageHelper.js`: helper to clear cached local bookings.
