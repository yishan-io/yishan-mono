import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTerminalWriteQueue } from "./writeQueue";

const mebibyte = () => new Uint8Array(1024 * 1024);

let finishers: Array<() => void> = [];
const write = vi.fn((_chunk: string | Uint8Array, callback?: () => void) => {
  if (callback) finishers.push(callback);
});

const onOverflow = vi.fn();
const finishWrites = () => {
  for (const finish of finishers.splice(0)) finish();
};

function createFullQueue() {
  const queue = createTerminalWriteQueue({ write }, onOverflow);
  for (let i = 0; i < 4; i += 1) queue.write(mebibyte());
  return queue;
}

beforeEach(() => {
  vi.clearAllMocks();
  finishers = [];
});

describe("createTerminalWriteQueue", () => {
  it("passes output on at once, up to its bound", () => {
    createFullQueue();
    expect(write).toHaveBeenCalledTimes(4);

    finishWrites();
    expect(onOverflow).not.toHaveBeenCalled();
  });

  it("takes more as xterm catches up", () => {
    const queue = createFullQueue();
    finishers.shift()?.();
    queue.write(mebibyte());
    finishWrites();

    expect(write).toHaveBeenCalledTimes(5);
    expect(onOverflow).not.toHaveBeenCalled();
  });

  it("drops everything past its bound and reports it once, when xterm has caught up", () => {
    const queue = createFullQueue();
    queue.write(mebibyte());
    finishers.shift()?.();
    queue.write(mebibyte());
    expect(onOverflow).not.toHaveBeenCalled();

    finishWrites();

    expect(write).toHaveBeenCalledTimes(4);
    expect(onOverflow).toHaveBeenCalledOnce();
  });

  it("writes again after it is cleared, also while old writes are still running", () => {
    const queue = createFullQueue();
    queue.write(mebibyte());
    finishers.shift()?.();
    queue.clear();
    queue.write(mebibyte());
    finishWrites();

    expect(write).toHaveBeenCalledTimes(5);
    expect(onOverflow).not.toHaveBeenCalled();
  });
});
