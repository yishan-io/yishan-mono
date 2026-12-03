import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTerminalWriteQueue } from "./writeQueue";

const MiB = 1024 * 1024;

let finishWrite: (() => void) | undefined;
const write = vi.fn((_chunk: string | Uint8Array, callback?: () => void) => {
  finishWrite = callback;
});

const onOverflow = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  let frame = 0;
  vi.stubGlobal("requestAnimationFrame", () => ++frame);
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createTerminalWriteQueue overflow", () => {
  it("keeps a long burst in full up to its bound", () => {
    const queue = createTerminalWriteQueue({ write }, onOverflow);
    queue.enqueue("$ ");
    for (let i = 0; i < 4; i += 1) queue.enqueue(new Uint8Array(MiB));
    for (let i = 0; i < 4; i += 1) finishWrite?.();

    expect(write).toHaveBeenCalledTimes(5);
    expect(onOverflow).not.toHaveBeenCalled();
  });

  it("drops everything past its bound and reports it once, when it can write again", () => {
    const queue = createTerminalWriteQueue({ write }, onOverflow);
    queue.enqueue("$ ");
    for (let i = 0; i < 5; i += 1) queue.enqueue(new Uint8Array(MiB));
    expect(onOverflow).not.toHaveBeenCalled();

    finishWrite?.();
    queue.enqueue(new Uint8Array(MiB));
    finishWrite?.();

    expect(onOverflow).toHaveBeenCalledOnce();
    expect(write).toHaveBeenCalledOnce();
  });

  it("reports an overflow while hidden as soon as it is shown", () => {
    const queue = createTerminalWriteQueue({ write }, onOverflow);
    queue.setDetached(true);
    for (let i = 0; i < 5; i += 1) queue.enqueue(new Uint8Array(MiB));
    queue.setDetached(false);

    expect(onOverflow).toHaveBeenCalledOnce();
  });

  it("writes again after it is cleared", () => {
    const queue = createTerminalWriteQueue({ write }, onOverflow);
    for (let i = 0; i < 5; i += 1) queue.enqueue(new Uint8Array(MiB));
    queue.clear();
    queue.enqueue("$ ");

    expect(write).toHaveBeenCalledWith("$ ", expect.any(Function));
  });
});
