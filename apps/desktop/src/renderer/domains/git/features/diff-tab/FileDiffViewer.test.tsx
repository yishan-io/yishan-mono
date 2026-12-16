// @vitest-environment jsdom

import { editorPreference } from "@renderer/domains/preferences";
import { seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { renderWithAppTheme } from "@renderer/testing/renderWithAppTheme";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FileDiffViewer } from "./FileDiffViewer";

/** Captured options from the last FileDiff render. */
let lastFileDiffOptions: Record<string, unknown> | undefined;

/** The lines the last FileDiff render was told to show selected. */
let lastSelectedLines: unknown;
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

vi.mock("@pierre/diffs/react", () => ({
  FileDiff: ({ options, selectedLines }: { options?: Record<string, unknown>; selectedLines?: unknown }) => {
    lastFileDiffOptions = options;
    lastSelectedLines = selectedLines;
    return <div data-testid="mock-file-diff" />;
  },
}));

beforeAll(async () => {
  const { initI18n, i18n } = await import("@renderer/i18n");
  await initI18n();
  await i18n.changeLanguage("en");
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
  lastFileDiffOptions = undefined;
  seedPreference(editorPreference);
});

describe("FileDiffViewer", () => {
  it("uses the responsive mode until the toolbar mode selection is changed", () => {
    rootWidth = 1200;
    renderWithAppTheme(
      <FileDiffViewer filePath="src/example.ts" oldContent="const oldValue = 1;" newContent="const newValue = 2;" />,
    );

    expect(lastFileDiffOptions?.diffStyle).toBe("split");

    rootWidth = 600;
    act(() => {
      MockResizeObserver.instances[0]?.trigger();
    });
    expect(lastFileDiffOptions?.diffStyle).toBe("unified");

    fireEvent.click(screen.getByRole("button", { name: "Switch to side-by-side view" }));
    expect(lastFileDiffOptions?.diffStyle).toBe("split");

    rootWidth = 600;
    act(() => {
      MockResizeObserver.instances[0]?.trigger();
    });
    expect(lastFileDiffOptions?.diffStyle).toBe("split");
  });

  it("keeps the lines the user selected, which the diff only shows when it is told to", () => {
    const onSelectLines = vi.fn();
    renderWithAppTheme(
      <FileDiffViewer filePath="src/a.ts" oldContent={"a\nb\n"} newContent={"a\nB\n"} onSelectLines={onSelectLines} />,
    );
    expect(lastFileDiffOptions?.enableLineSelection).toBe(true);
    const range = { start: 2, side: "additions", end: 2 };

    act(() => (lastFileDiffOptions?.onLineSelectionEnd as ((range: unknown) => void) | undefined)?.(range));

    expect(lastSelectedLines).toEqual(range);
    expect(onSelectLines).toHaveBeenCalledWith(expect.objectContaining({ text: "+B" }));
    act(() => (lastFileDiffOptions?.onLineSelectionEnd as ((range: unknown) => void) | undefined)?.(null));
    expect(lastSelectedLines).toBeNull();
    expect(onSelectLines).toHaveBeenLastCalledWith(null);
  });
});
