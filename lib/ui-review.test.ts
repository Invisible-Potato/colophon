import { describe, expect, it } from "vitest";
import { isUiReviewEnabled } from "./ui-review";

describe("UI review page", () => {
  it("is hidden from production builds", () => {
    expect(isUiReviewEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(isUiReviewEnabled({ NODE_ENV: "production", COLOPHON_UI_REVIEW: "0" })).toBe(false);
  });

  it("is available in development and to browser tests", () => {
    expect(isUiReviewEnabled({ NODE_ENV: "development" })).toBe(true);
    expect(isUiReviewEnabled({ NODE_ENV: "production", COLOPHON_UI_REVIEW: "1" })).toBe(true);
  });
});
