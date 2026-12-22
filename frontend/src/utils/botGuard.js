export function isHoneypotTriggered(value) {
  return Boolean(value && String(value).trim().length > 0);
}
