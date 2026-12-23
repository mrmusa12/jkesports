export const MIN_PASSWORD_LENGTH = 8;
export const MAX_DISPLAY_NAME_LENGTH = 60;
export const MAX_EMAIL_LENGTH = 120;

const EMAIL_FORMAT_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(email: string): string {
  return (email || '').trim().toLowerCase();
}

export function isValidEmailFormat(email: string): boolean {
  const clean = normalizeEmail(email);
  return clean.length >= 5 && clean.length <= MAX_EMAIL_LENGTH && EMAIL_FORMAT_REGEX.test(clean);
}

export function validateEmailLoginInput(email: string, password: string): string | null {
  if (!isValidEmailFormat(email)) {
    return 'Please enter a valid email address.';
  }
  if (!password || password.length === 0) {
    return 'Please enter your password.';
  }
  return null;
}

export function validateEmailSignupInput(params: {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
}): string | null {
  const cleanName = (params.fullName || '').trim();
  if (cleanName.length < 2) {
    return 'Please enter your full name (at least 2 characters).';
  }
  if (cleanName.length > MAX_DISPLAY_NAME_LENGTH) {
    return `Full name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer.`;
  }
  if (!isValidEmailFormat(params.email)) {
    return 'Please enter a valid email address.';
  }
  if (!params.password || params.password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
  }
  if (params.password !== params.confirmPassword) {
    return 'Passwords do not match.';
  }
  return null;
}

export function validatePasswordResetEmail(email: string): string | null {
  if (!isValidEmailFormat(email)) {
    return 'Please enter a valid registered email address.';
  }
  return null;
}

export function detectFirebaseAuthProvider(
  providerIds: ReadonlyArray<string | null | undefined>
): 'google' | 'email' {
  if (providerIds.includes('google.com')) return 'google';
  if (providerIds.includes('password')) return 'email';
  return 'google';
}
