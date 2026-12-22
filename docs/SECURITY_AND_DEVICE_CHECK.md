# FlashLedger – Security, Bot Protection & Device Check (Isha)

## 1. Threat Model
- **Bot hoarding:** Automated scripts flooding `/api/v1/holds` to lock seats.
- **Multi-device abuse:** One account opening multiple browsers/phones to bypass hold limits.
- **Replay / double-click:** Duplicate booking requests.

## 2. Bot Protection & Fallback Strategy
1. **Client-side guards (implemented):**
   - Hidden honeypot field (bots auto-fill it, humans don't).
   - Minimum interaction time check (< 800 ms submit flagged as suspicious).
   - Local sliding-window rate limiter on Reserve clicks.
2. **Fallback:** If suspicious activity is detected, block immediate hold and require a verification challenge before allowing retry.
3. **Production services (recommended):** Cloudflare Turnstile (free, privacy-friendly CAPTCHA) or Google reCAPTCHA v3 + backend rate limiting (Bucket4j / Redis).

## 3. Single-Device Check
- Generates a persistent per-browser `deviceId` stored in `localStorage`.
- Collects lightweight device fingerprint (platform, timezone, screen size, language).
- Tracks the active session/device so only one active device per user is allowed during checkout.
