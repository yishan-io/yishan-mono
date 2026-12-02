// @vitest-environment jsdom

import { editorSettingsStore } from "@renderer/domains/preferences";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { useImperativeHandle, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithAppTheme } from "../../../../testUtils/renderWithAppTheme";
import { MultiFileDiffViewer } from "./MultiFileDiffViewer";
import type { FileDiffEntry } from "./diffTypes";

/** Captured options from the last CodeView render. */
let lastCodeViewOptions: Record<string, unknown> | undefined;
let rootWidth = 0;

class MockResizeObserver {
  static instances: MockResizeObserver[] = [];

  constructor(private readonly callback: ResizeObserverCallback) {
    MockResizeObserver.instances.push(this);
  }

  disconnect = vi.fn();
  observe = vi.fn();

  trigger() {
    this.callback([], this as unknown as ResizeObserver);
  }
}

vi.mock("@pierre/diffs/react", async () => {
  const React = await import("react");

  const CodeView = React.forwardRef(function MockCodeView(
    {
      initialItems,
      options,
      renderCustomHeader,
    }: {
      initialItems: Array<{
        id: string;
        collapsed?: boolean;
        fileDiff?: { name?: string; type?: string };
        file?: { name?: string };
        version?: number;
      }>;
      options?: Record<string, unknown>;
      renderCustomHeader?: (item: {
        id: string;
        fileDiff?: { name?: string; type?: string };
        file?: { name?: string };
      }) => React.ReactNode;
    },
    ref: React.ForwardedRef<unknown>,
  ) {
    lastCodeViewOptions = options;
    const [items, setItems] = useState(initialItems);

    useImperativeHandle(ref, () => ({
      scrollTo: vi.fn(),
      setSelectedLines: vi.fn(),
      clearSelectedLines: vi.fn(),
      getItem: (id: string) => items.find((item) => item.id === id),
      updateItem: (nextItem: { id: string }) => {
        setItems((previousItems) =>
          previousItems.map((item) => (item.id === nextItem.id ? { ...item, ...nextItem } : item)),
        );
      },
    }));

    return (
      <div data-testid="mock-code-view">
        {items.map((item) => (
          <section key={item.id} data-testid={`diff-item-${item.id}`}>
            {renderCustomHeader?.({
              id: item.id,
              fileDiff: item.fileDiff,
              file: item.file ?? { name: item.fileDiff?.name },
            })}
            {!item.collapsed && <div>{`content:${item.id}`}</div>}
          </section>
        ))}
      </div>
    );
  });

  return { CodeView };
});

beforeEach(() => {
  MockResizeObserver.instances = [];
  rootWidth = 0;
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => ({ width: rootWidth }) as DOMRect);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  lastCodeViewOptions = undefined;
  editorSettingsStore.setState({ wordWrap: true, editorFontSize: 13, codeThemePreference: "yishan" });
});

const files: FileDiffEntry[] = [
  {
    path: "src/alpha.ts",
    oldContent: "const alpha = 1;\n",
    newContent: "const alpha = 2;\n",
    additions: 1,
    deletions: 1,
    changeKind: "modified" as const,
  },
  {
    path: "src/deleted.ts",
    oldContent: "const deleted = true;\n",
    newContent: "",
    additions: 0,
    deletions: 1,
    changeKind: "deleted" as const,
  },
];

describe("MultiFileDiffViewer", () => {
  it("uses the responsive mode until the toolbar mode selection is changed", () => {
    rootWidth = 1200;
    renderWithAppTheme(<MultiFileDiffViewer files={files} />);

    expect(lastCodeViewOptions?.diffStyle).toBe("split");

    rootWidth = 600;
    act(() => {
      MockResizeObserver.instances[0]?.trigger();
    });
    expect(lastCodeViewOptions?.diffStyle).toBe("unified");

    fireEvent.click(screen.getByRole("button", { name: "files.diffToolbar.toggleSideBySide" }));
    expect(lastCodeViewOptions?.diffStyle).toBe("split");

    rootWidth = 600;
    act(() => {
      MockResizeObserver.instances[0]?.trigger();
    });
    expect(lastCodeViewOptions?.diffStyle).toBe("split");
  });

  it("wires fold-all and unfold-all toolbar actions", () => {
    renderWithAppTheme(<MultiFileDiffViewer files={files} />);

    expect(screen.getByText("content:src/alpha.ts")).toBeTruthy();
    expect(screen.queryByText("content:src/deleted.ts")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "files.diffToolbar.fold" }));

    expect(screen.queryByText("content:src/alpha.ts")).toBeNull();
    expect(screen.queryByText("content:src/deleted.ts")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "files.diffToolbar.unfold" }));

    expect(screen.getByText("content:src/alpha.ts")).toBeTruthy();
    expect(screen.getByText("content:src/deleted.ts")).toBeTruthy();
  });

  it("toggles the diff search panel from the toolbar", () => {
    renderWithAppTheme(<MultiFileDiffViewer files={files} />);

    expect(screen.queryByLabelText("common.find.label")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "files.diffToolbar.toggleSearch" }));
    expect(screen.getByLabelText("common.find.label")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "files.diffToolbar.toggleSearch" }));
    expect(screen.queryByLabelText("common.find.label")).toBeNull();
  });

  it("opens a file without collapsing its diff row", () => {
    const onOpenFile = vi.fn();

    const firstFile = files[0];
    if (!firstFile) {
      throw new Error("Expected at least one test file");
    }

    renderWithAppTheme(<MultiFileDiffViewer files={[firstFile]} onOpenFile={onOpenFile} />);

    expect(screen.getByText("content:src/alpha.ts")).toBeTruthy();

    fireEvent.click(screen.getByTitle("files.diffToolbar.openFile"));

    expect(onOpenFile).toHaveBeenCalledWith("src/alpha.ts");
    expect(screen.getByText("content:src/alpha.ts")).toBeTruthy();
  });

  describe("word wrap from editor settings store", () => {
    it("passes overflow: wrap to CodeView when store wordWrap is true by default", () => {
      editorSettingsStore.setState({ wordWrap: true });
      renderWithAppTheme(<MultiFileDiffViewer files={files} />);

      expect(lastCodeViewOptions).toBeDefined();
      expect(lastCodeViewOptions?.overflow).toBe("wrap");
    });

    it("updates the store and passes overflow: scroll to CodeView after clicking the wrap toggle", () => {
      editorSettingsStore.setState({ wordWrap: true });
      renderWithAppTheme(<MultiFileDiffViewer files={files} />);

      expect(lastCodeViewOptions?.overflow).toBe("wrap");
      expect(editorSettingsStore.getState().wordWrap).toBe(true);

      fireEvent.click(screen.getByRole("button", { name: "files.diffToolbar.toggleWrap" }));

      expect(editorSettingsStore.getState().wordWrap).toBe(false);

      // The CodeView options should reflect the new store state after re-render
      expect(lastCodeViewOptions?.overflow).toBe("scroll");
    });
  });
});
