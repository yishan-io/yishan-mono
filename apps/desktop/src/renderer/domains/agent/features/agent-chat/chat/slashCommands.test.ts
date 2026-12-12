import { describe, expect, it } from "vitest";
import { parseSubagentCommand } from "./slashCommands";

describe("parseSubagentCommand", () => {
  it.each([
    ["/agent explore find the config", { kind: "start", role: "explore", prompt: "find the config" }],
    ["/agent worker  fix it\nand test", { kind: "start", role: "worker", prompt: "fix it\nand test" }],
    ["/agent explore", { kind: "usage" }],
    ["/agent", { kind: "usage" }],
    ["/agents", { kind: "list" }],
    ["/agentx do it", null],
    ["run /agent explore", null],
  ])("reads %j", (prompt, command) => {
    expect(parseSubagentCommand(prompt)).toEqual(command);
  });
});
