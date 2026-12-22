const REQUEST_LOG_KEY = 'flashledger_hold_attempts';
const WINDOW_MS = 60 * 1000;
const MAX_ATTEMPTS_PER_WINDOW = 5;
const MIN_HUMAN_DELAY_MS = 800;

export function isHoneypotTriggered(value) {
  return Boolean(value && String(value).trim().length > 0);
}

export function isSubmitTooFast(formLoadedAt) {
  if (!formLoadedAt) return false;
  return Date.now() - formLoadedAt < MIN_HUMAN_DELAY_MS;
}

export function checkRateLimit() {
  const now = Date.now();
  let attempts = [];
  try {
    attempts = JSON.parse(localStorage.getItem(REQUEST_LOG_KEY) || '[]');
  } catch {
    attempts = [];
  }
  const recent = attempts.filter((ts) => now - ts < WINDOW_MS);
  if (recent.length >= MAX_ATTEMPTS_PER_WINDOW) {
    const retryAfterSec = Math.ceil((WINDOW_MS - (now - recent[0])) / 1000);
    return { allowed: false, retryAfterSec, remaining: 0 };
  }
  recent.push(now);
  localStorage.setItem(REQUEST_LOG_KEY, JSON.stringify(recent));
  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: MAX_ATTEMPTS_PER_WINDOW - recent.length,
  };
}

export function evaluateBotRisk({ honeypotValue = '', formLoadedAt = 0 } = {}) {
  if (isHoneypotTriggered(honeypotValue)) {
    return { safe: false, reason: 'Bot activity detected (honeypot filled).' };
  }
  if (isSubmitTooFast(formLoadedAt)) {
    return { safe: false, reason: 'Submission too fast. Please verify you are human.' };
  }
  const rate = checkRateLimit();
  if (!rate.allowed) {
    return {
      safe: false,
      reason: `Too many requests. Please retry in ${rate.retryAfterSec}s.`,
    };
  }
  return { safe: true, remaining: rate.remaining };
}
