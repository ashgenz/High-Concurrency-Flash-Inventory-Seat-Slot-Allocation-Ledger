const MIN_HUMAN_DELAY_MS = 800;

export function isHoneypotTriggered(value) {
  return Boolean(value && String(value).trim().length > 0);
}

export function isSubmitTooFast(formLoadedAt) {
  if (!formLoadedAt) return false;
  return Date.now() - formLoadedAt < MIN_HUMAN_DELAY_MS;
}
