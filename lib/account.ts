export const PASSWORD_MIN_LENGTH = 12;
export const PASSPHRASE_MIN_LENGTH = 12;

export type SignUpInput = {
  fullName: string;
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
};

export type SignInInput = Pick<SignUpInput, "email" | "password">;

export type PassphraseInput = {
  passphrase: string;
  confirmPassphrase: string;
  acknowledged: boolean;
};

export type AccountField = keyof SignUpInput | keyof PassphraseInput;
export type AccountErrors = Partial<Record<AccountField, string>>;

/** What the review step may show. Passwords are deliberately not part of it. */
export type AccountDetails = Pick<SignUpInput, "fullName" | "username" | "email">;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME = /^[a-z0-9_]{3,30}$/;

export const normalizeUsername = (value: string) => value.trim().toLowerCase();

function emailError(email: string) {
  if (!email.trim()) return "Enter your email address.";
  return EMAIL.test(email.trim()) ? undefined : "Enter an email address like name@example.com.";
}

function withoutEmpty(errors: AccountErrors): AccountErrors {
  return Object.fromEntries(Object.entries(errors).filter(([, message]) => message));
}

export function validateSignUp(input: SignUpInput): AccountErrors {
  let confirmPassword: string | undefined;
  if (!input.confirmPassword) confirmPassword = "Enter your password again.";
  else if (input.confirmPassword !== input.password) confirmPassword = "The two passwords do not match.";

  return withoutEmpty({
    fullName: input.fullName.trim() ? undefined : "Enter your full name.",
    username: USERNAME.test(normalizeUsername(input.username))
      ? undefined
      : "Use 3 to 30 letters, numbers or underscores.",
    email: emailError(input.email),
    password:
      input.password.length >= PASSWORD_MIN_LENGTH
        ? undefined
        : `Use at least ${PASSWORD_MIN_LENGTH} characters.`,
    confirmPassword,
  });
}

export function validatePassphrase(input: PassphraseInput): AccountErrors {
  let confirmPassphrase: string | undefined;
  if (!input.confirmPassphrase) confirmPassphrase = "Enter your passphrase again.";
  else if (input.confirmPassphrase !== input.passphrase) confirmPassphrase = "The two passphrases do not match.";

  return withoutEmpty({
    passphrase:
      input.passphrase.length >= PASSPHRASE_MIN_LENGTH
        ? undefined
        : `Use at least ${PASSPHRASE_MIN_LENGTH} characters.`,
    confirmPassphrase,
    acknowledged: input.acknowledged ? undefined : "Confirm that you understand this before continuing.",
  });
}

export function validateSignIn(input: SignInInput): AccountErrors {
  return withoutEmpty({
    email: emailError(input.email),
    password: input.password ? undefined : "Enter your password.",
  });
}
