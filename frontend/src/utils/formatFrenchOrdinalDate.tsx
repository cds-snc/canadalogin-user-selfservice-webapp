import type { ReactNode } from "react";

// Accept both Intl's "1" and date-fns' "1er" for the first day.
export function formatFrenchOrdinalDate(
  value: string,
  language: string,
): ReactNode {
  if (language !== "fr" || !/^1(?:er)? /.test(value)) {
    return value;
  }

  return (
    <>
      1<sup>er</sup>
      {value.slice(value.indexOf(" "))}
    </>
  );
}
