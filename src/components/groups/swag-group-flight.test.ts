import { describe, expect, it } from "vitest";
import {
  getSwagMaxVisibleRow,
  SWAG_MAX_VISIBLE_ROW,
} from "./swag-group-flight";

describe("getSwagMaxVisibleRow", () => {
  it("keeps the minimum on short screens", () => {
    expect(getSwagMaxVisibleRow(800, 1, 176)).toBe(SWAG_MAX_VISIBLE_ROW);
  });

  it("flies every row a tall or zoomed-out screen can show", () => {
    expect(getSwagMaxVisibleRow(2000, 1, 176)).toBe(12);
    expect(getSwagMaxVisibleRow(1000, 0.5, 176)).toBe(12);
  });

  it("falls back to the minimum without a measurement", () => {
    expect(getSwagMaxVisibleRow(0, 1, 176)).toBe(SWAG_MAX_VISIBLE_ROW);
    expect(getSwagMaxVisibleRow(1000, 0, 176)).toBe(SWAG_MAX_VISIBLE_ROW);
  });
});
