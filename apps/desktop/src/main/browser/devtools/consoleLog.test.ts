import { describe, expect, it } from "vitest";
import { ConsoleLog, consoleEntryFrom, formatConsoleArgs, formatRemoteObject } from "./consoleLog";

const str = (value: string) => ({ type: "string", value });
const num = (value: number) => ({ type: "number", value, description: String(value) });

describe("consoleEntryFrom", () => {
  it("reads a console call with its level, location and, for errors, its stack", () => {
    const entry = consoleEntryFrom(
      "Runtime.consoleAPICalled",
      {
        type: "error",
        args: [str("Failed:"), num(3)],
        timestamp: 1000,
        stackTrace: { callFrames: [{ functionName: "load", url: "http://x/app.js", lineNumber: 9, columnNumber: 4 }] },
      },
      2,
    );
    expect(entry).toEqual({
      level: "error",
      source: "console",
      text: "Failed: 3",
      url: "http://x/app.js",
      line: 10,
      column: 5,
      stack: "at load (http://x/app.js:10:5)",
      timestamp: 1000,
      load: 2,
    });
  });

  it("maps console types to levels and leaves the stack out of plain logs", () => {
    const level = (type: string) => consoleEntryFrom("Runtime.consoleAPICalled", { type, args: [str("x")] }, 1)?.level;
    expect([level("log"), level("info"), level("debug"), level("warning"), level("assert")]).toEqual([
      "info",
      "info",
      "debug",
      "warning",
      "error",
    ]);
    const log = consoleEntryFrom(
      "Runtime.consoleAPICalled",
      { type: "log", args: [str("x")], stackTrace: { callFrames: [{ url: "a.js" }] } },
      1,
    );
    expect(log?.stack).toBeUndefined();
  });

  it("drops the messages of Yishan's own page scripts", () => {
    const own = { type: "log", args: [str('{"type":"yishan-inspect-element","tag":"div"}')] };
    expect(consoleEntryFrom("Runtime.consoleAPICalled", own, 1)).toBeUndefined();
  });

  it("reads an uncaught exception, splitting its message from its stack", () => {
    const entry = consoleEntryFrom(
      "Runtime.exceptionThrown",
      {
        timestamp: 5,
        exceptionDetails: {
          text: "Uncaught",
          url: "http://x/app.js",
          lineNumber: 0,
          columnNumber: 1,
          exception: {
            type: "object",
            subtype: "error",
            description: "TypeError: x is undefined\n    at f (app.js:1:2)",
          },
        },
      },
      1,
    );
    expect(entry).toMatchObject({
      level: "error",
      source: "exception",
      text: "TypeError: x is undefined",
      stack: "at f (app.js:1:2)",
      line: 1,
      column: 2,
    });
  });

  it("reads a browser log entry with its source", () => {
    const entry = consoleEntryFrom(
      "Log.entryAdded",
      {
        entry: {
          source: "network",
          level: "error",
          text: "Failed to load resource: 404",
          url: "http://x/a",
          timestamp: 9,
        },
      },
      3,
    );
    expect(entry).toMatchObject({ level: "error", source: "network", text: "Failed to load resource: 404", load: 3 });
  });

  it("ignores other events", () => {
    expect(consoleEntryFrom("Page.loadEventFired", {}, 1)).toBeUndefined();
  });
});

describe("formatConsoleArgs", () => {
  it("applies format specifiers and appends the remaining arguments", () => {
    expect(
      formatConsoleArgs([str("%s has %d items %c(styled)"), str("cart"), num(2.7), str("color: red"), num(1)]),
    ).toBe("cart has 2 items (styled) 1");
    expect(formatConsoleArgs([str("100%% done %s")])).toBe("100% done %s");
  });
});

describe("formatRemoteObject", () => {
  it("shows objects and arrays through their preview", () => {
    expect(
      formatRemoteObject({
        type: "object",
        description: "Object",
        preview: {
          overflow: true,
          properties: [
            { name: "id", type: "number", value: "1" },
            { name: "name", type: "string", value: "a" },
          ],
        },
      }),
    ).toBe('{id: 1, name: "a", …}');
    expect(
      formatRemoteObject({
        type: "object",
        subtype: "array",
        preview: { properties: [{ name: "0", type: "number", value: "1" }] },
      }),
    ).toBe("[1]");
    expect(formatRemoteObject({ type: "object", subtype: "null" })).toBe("null");
    expect(formatRemoteObject({ type: "undefined" })).toBe("undefined");
    expect(formatRemoteObject({ type: "number", unserializableValue: "NaN" })).toBe("NaN");
    expect(formatRemoteObject({ type: "function", description: "function f() {}" })).toBe("function f() {}");
  });
});

describe("ConsoleLog", () => {
  const entry = (level: "info" | "error", load: number, text: string) => ({
    level,
    source: "console",
    text,
    timestamp: 0,
    load,
  });

  it("returns the newest matching entries of the current load by default", () => {
    const log = new ConsoleLog();
    log.add(entry("error", 1, "old page"));
    log.add(entry("info", 2, "a"));
    log.add(entry("error", 2, "b"));
    log.add(entry("error", 2, "c"));

    expect(log.query({}, 2)).toEqual({
      entries: [entry("info", 2, "a"), entry("error", 2, "b"), entry("error", 2, "c")],
      omitted: 0,
    });
    expect(log.query({ levels: ["error"], limit: 1 }, 2)).toEqual({ entries: [entry("error", 2, "c")], omitted: 1 });
    expect(log.query({ levels: ["error"], includeEarlierLoads: true }, 2).entries.map((e) => e.text)).toEqual([
      "old page",
      "b",
      "c",
    ]);
  });
});
