import "@testing-library/jest-dom/vitest";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { formatFrenchOrdinalDate } from "../formatFrenchOrdinalDate";

describe("formatFrenchOrdinalDate", () => {
  it.each(["1 janvier 2000", "1er janvier 2000"])(
    "renders the French first day with a superscript suffix: %s",
    (value) => {
      const { container } = render(<>{formatFrenchOrdinalDate(value, "fr")}</>);

      expect(container).toHaveTextContent("1er janvier 2000");
      expect(container.querySelector("sup")).toHaveTextContent("er");
    },
  );

  it.each([
    { value: "2 janvier 2000", language: "fr" },
    { value: "11 janvier 2000", language: "fr" },
    { value: "21 janvier 2000", language: "fr" },
    { value: "January 1, 2000", language: "en" },
    { value: "1 January 2000", language: "en" },
  ])("leaves $value unchanged in $language", ({ value, language }) => {
    expect(formatFrenchOrdinalDate(value, language)).toBe(value);
  });
});
