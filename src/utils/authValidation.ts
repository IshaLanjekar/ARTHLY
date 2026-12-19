export interface RegisterFormInput {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export interface LoginFormInput {
  email: string;
  password: string;
}

export interface AuthValidationResult<T extends string> {
  valid: boolean;
  errors: Partial<Record<T, string>>;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateDisplayName(name: string): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) {
    return 'Enter your full name.';
  }
  if (trimmed.length < 2) {
    return 'Name must be at least 2 characters.';
  }
  if (trimmed.length > 80) {
    return 'Name must be 80 characters or fewer.';
  }
  return undefined;
}

export function validateEmail(email: string): string | undefined {
  const trimmed = email.trim();
  if (!trimmed) {
    return 'Enter your email address.';
  }
  if (!EMAIL_REGEX.test(trimmed) || trimmed.length > 160) {
    return 'Enter a valid email address.';
  }
  return undefined;
}

export function validatePasswordForRegistration(password: string): string | undefined {
  if (!password) {
    return 'Create a password.';
  }
  if (password.length < 8) {
    return 'Password must be at least 8 characters.';
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Include at least one letter and one number.';
  }
  return undefined;
}

export function validateRegisterInput(
  input: RegisterFormInput,
): AuthValidationResult<keyof RegisterFormInput> {
  const errors: Partial<Record<keyof RegisterFormInput, string>> = {};

  const nameError = validateDisplayName(input.name);
  if (nameError) errors.name = nameError;

  const emailError = validateEmail(input.email);
  if (emailError) errors.email = emailError;

  const passwordError = validatePasswordForRegistration(input.password);
  if (passwordError) errors.password = passwordError;

  if (!input.confirmPassword) {
    errors.confirmPassword = 'Confirm your password.';
  } else if (input.password !== input.confirmPassword) {
    errors.confirmPassword = 'Passwords do not match.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateLoginInput(
  input: LoginFormInput,
): AuthValidationResult<keyof LoginFormInput> {
  const errors: Partial<Record<keyof LoginFormInput, string>> = {};

  const emailError = validateEmail(input.email);
  if (emailError) errors.email = emailError;

  if (!input.password) {
    errors.password = 'Enter your password.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function mapAuthErrorCode(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters with letters and numbers.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in window was closed before completing authentication.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Please allow popups and try again.';
    case 'auth/requires-recent-login':
      return 'For your security, please enter your current password or sign in again to complete this change.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not yet enabled in Firebase Authentication. Enable the Email/Password provider in Firebase Console or continue with Google.';
    default:
      if (error instanceof Error && error.message) {
        return error.message;
      }
      return 'Authentication failed. Please try again.';
  }
}
