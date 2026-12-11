import { describe, expect, it } from "vitest";

import { pickTaskProjectId, taskStatuses } from "@/tasks/taskList";

describe("taskStatuses", () => {
  it("splits open work from ended work", () => {
    expect(taskStatuses("open")).toEqual(["new", "progressing"]);
    expect(taskStatuses("done")).toEqual(["done", "cancelled"]);
  });
});

describe("pickTaskProjectId", () => {
  const ids = ["a", "b", "c"];

  it("keeps the picked project while it is there", () => {
    expect(pickTaskProjectId(ids, "c", "b")).toBe("c");
  });

  it("falls back to the shown workspace's project, then the first", () => {
    expect(pickTaskProjectId(ids, "gone", "b")).toBe("b");
    expect(pickTaskProjectId(ids, null, "gone")).toBe("a");
    expect(pickTaskProjectId([], null, null)).toBeNull();
  });
});
