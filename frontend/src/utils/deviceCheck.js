const DEVICE_ID_KEY = 'flashledger_device_id';
const ACTIVE_SESSION_KEY = 'flashledger_active_device_session';

export function getOrCreateDeviceId() {
  let id = localStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

export function getDeviceFingerprint() {
  return {
    deviceId: getOrCreateDeviceId(),
    userAgent: navigator.userAgent,
    platform: navigator.platform || 'unknown',
    language: navigator.language || 'en',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown',
    screen: `${window.screen.width}x${window.screen.height}`,
    timestamp: new Date().toISOString(),
  };
}

export function registerActiveDevice(userId = 'guest') {
  const session = {
    userId,
    deviceId: getOrCreateDeviceId(),
    updatedAt: Date.now(),
  };
  localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(session));
  return session;
}

export function isSameActiveDevice(userId = 'guest') {
  try {
    const raw = localStorage.getItem(ACTIVE_SESSION_KEY);
    if (!raw) return true;
    const session = JSON.parse(raw);
    if (session.userId !== userId) return true;
    return session.deviceId === getOrCreateDeviceId();
  } catch {
    return true;
  }
}
