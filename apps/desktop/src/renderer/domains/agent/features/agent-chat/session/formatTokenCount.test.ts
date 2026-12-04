import { describe, expect, it } from "vitest";
import { formatTokenCount } from "./formatTokenCount";

describe("formatTokenCount", () => {
  it("formats small counts as they are", () => {
    expect(formatTokenCount(0)).toBe("0");
    expect(formatTokenCount(999)).toBe("999");
  });

  it("uses compact k/m units for large counts", () => {
    expect(formatTokenCount(2_206)).toBe("2.2K");
    expect(formatTokenCount(128_000)).toBe("128K");
    expect(formatTokenCount(1_500_000)).toBe("1.5M");
  });

  it("clamps negative counts to zero", () => {
    expect(formatTokenCount(-5)).toBe("0");
  });
});
