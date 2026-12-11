import { describe, expect, it } from "vitest";

import { taskStatuses } from "@/tasks/taskList";

describe("taskStatuses", () => {
  it("splits open work from ended work", () => {
    expect(taskStatuses("open")).toEqual(["new", "progressing"]);
    expect(taskStatuses("done")).toEqual(["done", "cancelled"]);
  });
});
