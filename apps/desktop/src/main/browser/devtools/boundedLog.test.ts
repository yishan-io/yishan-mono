import { describe, expect, it } from "vitest";
import { BoundedLog, newest } from "./boundedLog";

describe("BoundedLog", () => {
  it("keeps only the newest items, oldest first", () => {
    const log = new BoundedLog<number>(3);
    for (const n of [1, 2, 3, 4, 5]) log.push(n);
    expect(log.values()).toEqual([3, 4, 5]);
  });
});

describe("newest", () => {
  it("returns the newest items and counts the ones left out", () => {
    expect(newest([1, 2, 3, 4], 2)).toEqual({ items: [3, 4], omitted: 2 });
    expect(newest([1, 2], 5)).toEqual({ items: [1, 2], omitted: 0 });
    expect(newest([1, 2], 0)).toEqual({ items: [], omitted: 2 });
  });
});
