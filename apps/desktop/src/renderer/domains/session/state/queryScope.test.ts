import { describe, expect, it } from "vitest";
import { toQueryScope } from "./queryScope";

describe("toQueryScope", () => {
  it("trims the daemon id and turns a missing one into null", () => {
    expect(toQueryScope(" d1 ")).toEqual({ daemonId: "d1" });
    expect(toQueryScope("  ")).toEqual({ daemonId: null });
    expect(toQueryScope(undefined)).toEqual({ daemonId: null });
  });
});
