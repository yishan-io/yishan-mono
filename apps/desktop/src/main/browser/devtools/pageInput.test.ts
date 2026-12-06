import { describe, expect, it, vi } from "vitest";
import { click, evaluate, type } from "./pageInput";

/** A `send` that answers from `responses` and records every command. */
function fakeSend(responses: Record<string, (params: Record<string, unknown>) => unknown> = {}) {
  const commands: [string, Record<string, unknown>][] = [];
  const send = vi.fn(async (method: string, params: object = {}) => {
    commands.push([method, params as Record<string, unknown>]);
    return responses[method]?.(params as Record<string, unknown>) ?? {};
  });
  return { send, commands, methods: () => commands.map(([method]) => method) };
}

describe("evaluate", () => {
  it("returns a value as JSON and undefined as text", async () => {
    const { send } = fakeSend({ "Runtime.evaluate": () => ({ result: { type: "object", value: { a: 1 } } }) });
    expect(await evaluate(send, "({a: 1})")).toEqual({ value: '{\n  "a": 1\n}', type: "object", truncated: false });

    const undefinedSend = fakeSend({ "Runtime.evaluate": () => ({ result: { type: "undefined" } }) }).send;
    expect((await evaluate(undefinedSend, "void 0")).value).toBe("undefined");
  });

  it("awaits promises, cuts long values and reports what the script threw", async () => {
    const long = fakeSend({ "Runtime.evaluate": () => ({ result: { type: "string", value: "x".repeat(20) } }) });
    expect(await evaluate(long.send, "s", 5)).toEqual({ value: '"xxxx', type: "string", truncated: true });
    expect(long.commands[0]?.[1]).toMatchObject({ awaitPromise: true, returnByValue: true });

    const thrown = fakeSend({
      "Runtime.evaluate": () => ({
        result: { type: "object" },
        exceptionDetails: { text: "Uncaught", exception: { description: "ReferenceError: nope is not defined" } },
      }),
    });
    await expect(evaluate(thrown.send, "nope")).rejects.toThrow("The script threw: ReferenceError: nope");
  });
});

describe("click", () => {
  it("presses and releases the mouse in the middle of the element", async () => {
    const page = fakeSend({ "DOM.getContentQuads": () => ({ quads: [[10, 20, 30, 20, 30, 40, 10, 40]] }) });
    await click(page.send, 7);

    expect(page.methods()).toEqual([
      "DOM.scrollIntoViewIfNeeded",
      "DOM.getContentQuads",
      "Input.dispatchMouseEvent",
      "Input.dispatchMouseEvent",
      "Input.dispatchMouseEvent",
    ]);
    expect(page.commands[3]?.[1]).toMatchObject({ type: "mousePressed", x: 20, y: 30, button: "left" });
    expect(page.commands[0]?.[1]).toEqual({ backendNodeId: 7 });
  });

  it("refuses an element without a box and one the page no longer has", async () => {
    const hidden = fakeSend({ "DOM.getContentQuads": () => ({ quads: [] }) });
    await expect(click(hidden.send, 7)).rejects.toThrow("Element 7 is not visible");

    const gone = fakeSend({
      "DOM.getContentQuads": () => {
        throw new Error("No node with given id found");
      },
    });
    await expect(click(gone.send, 7)).rejects.toThrow("take a new snapshot");
  });
});

describe("type", () => {
  it("focuses the element and inserts the text", async () => {
    const page = fakeSend();
    await type(page.send, 7, "hello");
    expect(page.methods()).toEqual(["DOM.focus", "Input.insertText"]);
    expect(page.commands[1]?.[1]).toEqual({ text: "hello" });
  });

  it("selects the contents to replace them, and presses Enter to submit", async () => {
    const page = fakeSend({ "DOM.resolveNode": () => ({ object: { objectId: "o1" } }) });
    await type(page.send, 7, "new", { clear: true, submit: true });
    expect(page.methods()).toEqual([
      "DOM.focus",
      "DOM.resolveNode",
      "Runtime.callFunctionOn",
      "Input.insertText",
      "Input.dispatchKeyEvent",
      "Input.dispatchKeyEvent",
    ]);
    expect(page.commands[4]?.[1]).toMatchObject({ type: "keyDown", key: "Enter", text: "\r" });
  });

  it("deletes the contents when clearing with no text", async () => {
    const page = fakeSend({ "DOM.resolveNode": () => ({ object: { objectId: "o1" } }) });
    await type(page.send, 7, "", { clear: true });
    expect(page.methods().slice(-2)).toEqual(["Input.dispatchKeyEvent", "Input.dispatchKeyEvent"]);
    expect(page.commands.at(-2)?.[1]).toMatchObject({ key: "Backspace" });
  });
});
