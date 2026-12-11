import { describe, expect, it } from "vitest";

import { pickProjectId } from "@/workspaces/pickProjectId";

describe("pickProjectId", () => {
  const ids = ["a", "b", "c"];

  it("keeps the picked project while it is there", () => {
    expect(pickProjectId(ids, "c", "b")).toBe("c");
  });

  it("falls back to the shown workspace's project, then the first", () => {
    expect(pickProjectId(ids, "gone", "b")).toBe("b");
    expect(pickProjectId(ids, null, "gone")).toBe("a");
    expect(pickProjectId([], null, null)).toBeNull();
  });
});
