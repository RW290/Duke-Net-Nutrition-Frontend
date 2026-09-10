const NETID_STORAGE_KEY = 'blue-plate-duke-netid';
const NETID_PATTERN = /^[a-z][a-z0-9]*$/;

export function normalizeNetId(value: string): string {
  return value.toLowerCase().replace(/\s+/g, '');
}

export function validateNetId(value: string): string | null {
  const normalized = normalizeNetId(value);
  if (!normalized) return 'Enter your Duke NetID.';
  if (!NETID_PATTERN.test(normalized)) {
    return 'Use the short handle from your Duke email. It must start with a letter and contain only letters and numbers.';
  }
  return null;
}

export function getStoredNetId(): string | null {
  try {
    const value = localStorage.getItem(NETID_STORAGE_KEY);
    if (!value) return null;
    const normalized = normalizeNetId(value);
    return validateNetId(normalized) ? null : normalized;
  } catch {
    return null;
  }
}

export function saveNetId(value: string): string {
  const normalized = normalizeNetId(value);
  const validationError = validateNetId(normalized);
  if (validationError) throw new Error(validationError);
  try {
    localStorage.setItem(NETID_STORAGE_KEY, normalized);
  } catch {
    throw new Error('Your NetID could not be saved on this device. Check your browser storage settings and try again.');
  }
  return normalized;
}