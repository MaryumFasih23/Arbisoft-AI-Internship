import { describe, expect, it } from "vitest";
import { axisMaximum } from "./chart";
import { formatDay } from "./format";
import { validateDateRange, validateEmail } from "./validation";

it.each([
  [0, 2],
  [2, 2],
  [3, 4],
  [9, 10],
  [11, 20],
  [100, 100],
  [101, 200],
  [82_196, 100_000],
])("scales an axis for %i up to %i, with a whole number in the middle", (value, expected) => {
  expect(axisMaximum(value)).toBe(expected);
  expect(Number.isInteger(axisMaximum(value) / 2)).toBe(true);
});

it("shows calendar days unchanged in every time zone", () => {
  expect(formatDay("2026-01-02")).toBe("2 Jan 2026");
});

describe("validation", () => {
  it.each(["", "  ", "name", "name@", "a b@example.com"])("refuses the email %j", (value) => {
    expect(validateEmail(value)).toBeDefined();
  });

  it("accepts an email with surrounding spaces, which are trimmed later", () => {
    expect(validateEmail(" a@example.com ")).toBeUndefined();
  });

  it("accepts open and single-day ranges but not reversed or incomplete ones", () => {
    expect(validateDateRange(undefined, "2026-01-01")).toBeUndefined();
    expect(validateDateRange("2026-01-01", "2026-01-01")).toBeUndefined();
    expect(validateDateRange("2026-01-02", "2026-01-01")).toBeDefined();
    expect(validateDateRange("0202-01-01", "2026-01-01")).toBeDefined();
  });
});
