// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ContextMenu, type ContextMenuEntry } from "./ContextMenu";

/** Stable like the callers' anchor state: a new object means the menu was opened again. */
const ANCHOR_POSITION = { top: 10, left: 10 };

function ContextMenuHarness(input: { items: ContextMenuEntry[] }) {
  const [isOpen, setIsOpen] = useState(true);

  return (
    <ContextMenu
      open={isOpen}
      onClose={() => {
        setIsOpen(false);
      }}
      anchorPosition={ANCHOR_POSITION}
      items={input.items}
    />
  );
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ContextMenu", () => {
  it("closes nested menus before running a selection handler", () => {
    const onJetBrainsSelect = vi.fn();

    render(
      <ContextMenuHarness
        items={[
          {
            id: "open-in",
            label: "Open in",
            items: [
              {
                id: "jetbrains",
                label: "JetBrains",
                items: [
                  {
                    id: "webstorm",
                    label: "WebStorm",
                    onSelect: onJetBrainsSelect,
                  },
                ],
              },
            ],
          },
        ]}
      />,
    );

    fireEvent.mouseEnter(screen.getByRole("menuitem", { name: "Open in" }));
    fireEvent.mouseEnter(screen.getByRole("menuitem", { name: "JetBrains" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "WebStorm" }));

    expect(screen.queryByRole("menuitem", { name: "Open in" })).toBeNull();
    expect(onJetBrainsSelect).toHaveBeenCalledTimes(1);
  });

  it("renders divider entries between action items", () => {
    render(
      <ContextMenuHarness
        items={[
          { id: "copy", label: "Copy", onSelect: () => undefined },
          { kind: "divider", id: "divider-1" },
          { id: "paste", label: "Paste", onSelect: () => undefined },
        ]}
      />,
    );

    expect(screen.getByRole("menuitem", { name: "Copy" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Paste" })).toBeTruthy();
    expect(document.querySelectorAll("hr.MuiDivider-root").length).toBeGreaterThan(0);
  });

  it("shows updated entries in a submenu that is already open", () => {
    const submenu = (label: string): ContextMenuEntry[] => [
      { id: "open-in", label: "Open in", items: [{ id: "app", label }] },
    ];
    const { rerender } = render(<ContextMenuHarness items={submenu("Loading")} />);
    fireEvent.mouseEnter(screen.getByRole("menuitem", { name: "Open in" }));

    rerender(<ContextMenuHarness items={submenu("WebStorm")} />);

    expect(screen.getByRole("menuitem", { name: "WebStorm" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Loading" })).toBeNull();
  });
});
