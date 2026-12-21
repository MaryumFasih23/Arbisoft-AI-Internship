import { EARLIEST_DATE, MAX_NAME_LENGTH, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "../config";

/** Each validator returns a message for the user, or undefined when the value is acceptable. */
export type Validator = (value: string) => string | undefined;

export const validateEmail: Validator = (value) => {
  if (!value.trim()) return "Enter an email address.";
  // Deliberately loose: the API performs the full check.
  return /^\S+@\S+\.\S+$/.test(value.trim())
    ? undefined
    : "Enter a valid email address, such as name@company.com.";
};

export const validateRequiredPassword: Validator = (value) =>
  value ? undefined : "Enter your password.";

export const validateNewPassword: Validator = (value) => {
  if (value.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  return value.length > MAX_PASSWORD_LENGTH
    ? `Use at most ${MAX_PASSWORD_LENGTH} characters.`
    : undefined;
};

export const validateFullName: Validator = (value) => {
  if (!value.trim()) return "Enter a full name.";
  return value.trim().length > MAX_NAME_LENGTH
    ? `Use at most ${MAX_NAME_LENGTH} characters.`
    : undefined;
};

export function validateDateRange(from?: string, to?: string): string | undefined {
  // ISO dates sort chronologically as plain text. A year still being typed is an early date.
  if ((from && from < EARLIEST_DATE) || (to && to < EARLIEST_DATE)) {
    return "Choose dates from the year 2000 onwards.";
  }
  return from && to && from > to ? "The start date must not be after the end date." : undefined;
}
