import { describe, expect, it } from "vitest";
import { shortTaskId } from "./task";
import { getToolActionKey } from "./toolAction";

describe("getToolActionKey", () => {
  it.each([
    ["bash", {}, "run"],
    ["task_read", {}, "readTaskBrief"],
    ["task_read", { document: "notes" }, "readTaskNotes"],
    ["task_write", { document: "plan" }, "writeTaskPlan"],
    ["task_write", { document: "other" }, "writeTask"],
    ["mystery_tool", {}, null],
    ["constructor", {}, null],
  ])("names %s %j as %s", (name, args, key) => {
    expect(getToolActionKey(name, args)).toBe(key);
  });
});

describe("shortTaskId", () => {
  it("keeps the first block of a UUID and other ids whole", () => {
    expect(shortTaskId("4be9c206-0d99-4632-90d2-084123131988")).toBe("4be9c206");
    expect(shortTaskId("dark-mode")).toBe("dark-mode");
  });
});
