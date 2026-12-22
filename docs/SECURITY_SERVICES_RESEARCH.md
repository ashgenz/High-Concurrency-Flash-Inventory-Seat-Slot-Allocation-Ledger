# Recommended Security Services for FlashLedger

| Need | Recommended Service | Free Tier | Why It Fits |
|---|---|---|---|
| Bot / CAPTCHA | **Cloudflare Turnstile** | Yes (unlimited basic) | Zero-friction CAPTCHA alternative |
| API Rate Limiting | **Bucket4j + Redis** | Open source | Stops burst bots per IP / deviceId |
| DDoS / WAF | **Cloudflare Proxy / WAF** | Yes | Shields backend during ticket drops |
| Device Fingerprinting | **FingerprintJS (OSS)** | Open source | Stronger single-device enforcement |
| Auth Tokens | **JWT (already in backend)** | Built-in | Stateless auth across endpoints |
