// @vitest-environment jsdom

import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { appHotkeys } from "../../../../../shortcuts/appHotkeys";
import { fileTreeStore } from "../../../state/fileTreeStore";
import { useSignalHandlers } from "./useSignalHandlers";

const handleRequestFileDeletion = vi.fn();
const onUndoLastEntryOperation = vi.fn();

function Probe() {
  useSignalHandlers({
    selectedPath: "src/index.ts",
    canUndoLastEntryOperation: true,
    handleRequestFileDeletion,
    onUndoLastEntryOperation,
  });

  return (
    <>
      <div data-testid="repo-file-tree-area">
        <button type="button">tree row</button>
      </div>
      <input aria-label="name" />
      <button type="button">elsewhere</button>
    </>
  );
}

function renderProbe() {
  return render(
    <HotkeysProvider appHotkeys={appHotkeys} defaultOptions={{ platform: "mac", hotkey: { capture: true } }}>
      <Probe />
    </HotkeysProvider>,
  );
}

function pressFrom(target: HTMLElement, key: string, code: string) {
  target.focus();
  fireEvent.keyDown(target, { key, code, metaKey: true });
}

describe("useSignalHandlers", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("deletes the selected entry and undoes while focus is outside the tree", () => {
    const view = renderProbe();
    const elsewhere = view.getByRole("button", { name: "elsewhere" });

    pressFrom(elsewhere, "Backspace", "Backspace");
    pressFrom(elsewhere, "z", "KeyZ");

    expect(handleRequestFileDeletion).toHaveBeenCalledWith("src/index.ts");
    expect(onUndoLastEntryOperation).toHaveBeenCalledOnce();
  });

  it("leaves the keys to the tree's own handler and to text fields", () => {
    const view = renderProbe();

    pressFrom(view.getByRole("button", { name: "tree row" }), "Backspace", "Backspace");
    pressFrom(view.getByRole("textbox", { name: "name" }), "Backspace", "Backspace");
    pressFrom(view.getByRole("textbox", { name: "name" }), "z", "KeyZ");

    expect(handleRequestFileDeletion).not.toHaveBeenCalled();
    expect(onUndoLastEntryOperation).not.toHaveBeenCalled();
  });

  it("answers each request from the app menu once", () => {
    const view = renderProbe();

    act(() => fileTreeStore.getState().ask({ kind: "delete" }));
    act(() => fileTreeStore.getState().ask({ kind: "undo" }));
    view.unmount();
    renderProbe();

    expect(handleRequestFileDeletion).toHaveBeenCalledExactlyOnceWith("src/index.ts");
    expect(onUndoLastEntryOperation).toHaveBeenCalledOnce();
    expect(fileTreeStore.getState().request).toBeNull();
  });
});
