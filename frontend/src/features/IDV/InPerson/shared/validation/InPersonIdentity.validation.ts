export const MAX_NAME_LENGTH = 80; // Move this to constants.ts if needed (if we wanted to use it in other places, but for now it's only used here)

export type NameValidationError = "required_or_invalid";

export type RequiredValidationError = "required";

export interface InPersonSharedSummaryErrorCodes {
  dateOfBirth?: DateOfBirthValidationError;
  address?: RequiredValidationError;
  province?: RequiredValidationError;
}

const NAME_REGEX = /^\p{L}[\p{L}\p{M}' -]*$/u;

export const isNonEmptyTrimmed = (value: string): boolean =>
  value.trim().length > 0;

export const isValidName = (value: string): boolean => {
  if (value !== value.trim()) {
    return false;
  }

  if (value.length === 0 || value.length > MAX_NAME_LENGTH) {
    return false;
  }

  return NAME_REGEX.test(value);
};

export interface DateOfBirthParts {
  year: number;
  month?: number;
  day?: number;
}

// Matches the GcdsDateInput value ("YYYY-MM-DD", with empty segments for
// omitted parts, e.g. "1990--" or "1990-05-") as well as "YYYY" and "YYYY-MM".
const DATE_OF_BIRTH_SEGMENTS_REGEX = /^(\d*)(?:-(\d*)(?:-(\d*))?)?$/;

const splitDateOfBirth = (
  value: string,
): { year: string; month: string; day: string } | null => {
  const match = value.trim().match(DATE_OF_BIRTH_SEGMENTS_REGEX);

  if (!match) {
    return null;
  }

  return { year: match[1] ?? "", month: match[2] ?? "", day: match[3] ?? "" };
};

/**
 * Parses a date of birth that may be a year only, a year and month, or a full date.
 * Returns null when the value is structurally invalid (e.g. day without month).
 */
export const parseDateOfBirth = (value: string): DateOfBirthParts | null => {
  const segments = splitDateOfBirth(value);

  if (!segments) {
    return null;
  }

  const { year, month, day } = segments;

  if (!/^\d{4}$/.test(year)) {
    return null;
  }

  if (!month) {
    return day ? null : { year: Number(year) };
  }

  if (!/^\d{1,2}$/.test(month) || (day && !/^\d{1,2}$/.test(day))) {
    return null;
  }

  return {
    year: Number(year),
    month: Number(month),
    ...(day ? { day: Number(day) } : {}),
  };
};

/**
 * Converts a date of birth into its ISO form: "YYYY", "YYYY-MM" or "YYYY-MM-DD".
 * Returns the trimmed input unchanged when it cannot be parsed.
 */
export const normalizeDateOfBirth = (value: string): string => {
  const parsed = parseDateOfBirth(value);

  if (!parsed) {
    return value.trim();
  }

  const { year, month, day } = parsed;
  const pad = (part: number) => String(part).padStart(2, "0");

  return [String(year), month && pad(month), day && pad(day)]
    .filter(Boolean)
    .join("-");
};

export const formatDateOfBirthForDisplay = (
  value: string,
  locale = "en-US",
): string => {
  const trimmedValue = value.trim();

  if (!trimmedValue) {
    return "";
  }

  const parsed = parseDateOfBirth(trimmedValue);

  if (parsed) {
    const { year, month, day } = parsed;

    if (month === undefined) {
      return String(year);
    }

    const parsedDate = new Date(year, month - 1, day ?? 1);

    return new Intl.DateTimeFormat(locale, {
      month: "long",
      ...(day !== undefined ? { day: "numeric" } : {}),
      year: "numeric",
    }).format(parsedDate);
  }

  // Already-formatted partial dates (e.g. "May 1990") must not be re-parsed,
  // otherwise Date() would fill in a day that the user never provided.
  if (/^\D*\d{4}\D*$/.test(trimmedValue)) {
    return trimmedValue;
  }

  const parsedDate = new Date(trimmedValue);

  if (Number.isNaN(parsedDate.getTime())) {
    return trimmedValue;
  }

  return new Intl.DateTimeFormat(locale, {
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(parsedDate);
};

export type DateOfBirthValidationError =
  "required" | "invalid" | "year" | "future";

export const getDateOfBirthValidationError = (
  value: string,
): DateOfBirthValidationError | null => {
  const segments = splitDateOfBirth(value);

  if (
    value.trim().length === 0 ||
    (segments && !segments.year && !segments.month && !segments.day)
  ) {
    return "required";
  }

  const parsed = parseDateOfBirth(value);

  if (!parsed) {
    return "invalid";
  }

  const { year, month, day } = parsed;

  if (year <= 1900) {
    return "year";
  }

  if (month !== undefined && (month < 1 || month > 12)) {
    return "invalid";
  }

  const today = new Date();
  const currentYear = today.getUTCFullYear();
  const currentMonth = today.getUTCMonth() + 1;

  if (month === undefined) {
    return year > currentYear ? "future" : null;
  }

  if (day === undefined) {
    return year > currentYear || (year === currentYear && month > currentMonth)
      ? "future"
      : null;
  }

  const utcDate = new Date(Date.UTC(year, month - 1, day));

  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    return "invalid";
  }

  const todayUtc = new Date(
    Date.UTC(currentYear, today.getUTCMonth(), today.getUTCDate()),
  );

  if (utcDate > todayUtc) {
    return "future";
  }

  return null;
};

export const isValidDateOfBirth = (value: string): boolean => {
  return getDateOfBirthValidationError(value) === null;
};
