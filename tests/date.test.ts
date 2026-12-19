import { test, expect } from "vitest";
import { dateParts, dateISO } from "../src/contracts/shared/date-parts";
test("datas do calendário mobile usam formato brasileiro e validam dias reais", () => {
  expect(dateISO(dateParts("29/02/2024"))).toBe("2024-02-29");
  expect(dateISO(dateParts("29/02/2025"))).toBe("");
  expect(dateParts("2026-10-09")).toEqual(["09", "10", "2026"]);
  expect(dateISO(["31", "04", "2026"])).toBe("");
  expect(dateISO(["1", "1", "2026"])).toBe("2026-01-01");
});
