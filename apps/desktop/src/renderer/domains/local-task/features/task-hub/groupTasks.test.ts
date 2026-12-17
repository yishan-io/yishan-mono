import type { Task } from "@yishan-io/core/daemon/generated";
import { describe, expect, it } from "vitest";
import { groupTaskRows } from "./groupTasks";

const task = (id: string, status: Task["status"]) => ({ id, status }) as Task;

describe("groupTaskRows", () => {
  const tasks = [task("a", "new"), task("b", "done"), task("c", "progressing"), task("d", "new")];

  it("puts work in hand first and folds finished groups, leaving out empty ones", () => {
    expect(groupTaskRows(tasks, new Set())).toEqual([
      { kind: "group", status: "progressing", count: 1, open: true },
      { kind: "task", task: tasks[2] },
      { kind: "group", status: "new", count: 2, open: true },
      { kind: "task", task: tasks[0] },
      { kind: "task", task: tasks[3] },
      { kind: "group", status: "done", count: 1, open: false },
    ]);
  });

  it("flips a group the user toggled", () => {
    const items = groupTaskRows(tasks, new Set<Task["status"]>(["done", "new"]));
    expect(items.filter((item) => item.kind === "group").map((item) => [item.status, item.open])).toEqual([
      ["progressing", true],
      ["new", false],
      ["done", true],
    ]);
    expect(items.at(-1)).toEqual({ kind: "task", task: tasks[1] });
  });

  it("shows Done a page at a time, with a row offering more and, past the first page, fewer", () => {
    const done = Array.from({ length: 45 }, (_, index) => task(`d${index}`, "done"));
    const open = new Set<Task["status"]>(["done"]);
    const first = groupTaskRows(done, open);
    expect(first.filter((item) => item.kind === "task")).toHaveLength(20);
    expect(first.at(-1)).toEqual({ kind: "more", status: "done", remaining: 25, canFold: false });
    const all = groupTaskRows(done, open, 60);
    expect(all.filter((item) => item.kind === "task")).toHaveLength(45);
    expect(all.at(-1)).toEqual({ kind: "more", status: "done", remaining: 0, canFold: true });
  });
});
