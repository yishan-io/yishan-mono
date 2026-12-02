// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type PaneBranch, type SplitPaneNode, createLeaf } from "../../state/split-pane";
import { PaneTree } from "./PaneTree";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("./Pane", () => ({
  Pane: ({ workspaceId, pane }: { workspaceId: string; pane: { id: string } }) => (
    <div data-testid={`pane-${pane.id}`}>{workspaceId}</div>
  ),
}));

const left = createLeaf("left", ["tab-1"], "tab-1");
const right = createLeaf("right", ["tab-2"], "tab-2");

function branch(id: string, direction: PaneBranch["direction"], second: SplitPaneNode = right): PaneBranch {
  return { kind: "branch", id, direction, ratio: 0.5, first: left, second };
}

afterEach(cleanup);

describe("PaneTree", () => {
  it("renders a single pane", () => {
    render(<PaneTree workspaceId="w1" node={left} />);

    expect(screen.getByTestId("pane-left").textContent).toBe("w1");
    expect(screen.queryByRole("separator")).toBeNull();
  });

  it.each(["horizontal", "vertical"] as const)("separates the panes of a %s split", (direction) => {
    render(<PaneTree workspaceId="w1" node={branch("b", direction)} />);

    expect(screen.getByTestId("split-branch-b")).toBeTruthy();
    expect(screen.getByTestId("pane-left")).toBeTruthy();
    expect(screen.getByTestId("pane-right")).toBeTruthy();
    expect(screen.getByRole("separator").getAttribute("aria-orientation")).toBe(direction);
  });

  it("renders nested splits", () => {
    const inner = { ...branch("inner", "vertical"), first: createLeaf("top", ["tab-3"], "tab-3") };
    render(<PaneTree workspaceId="w1" node={branch("outer", "horizontal", inner)} />);

    expect(screen.getAllByTestId(/^pane-/)).toHaveLength(3);
    expect(screen.getAllByRole("separator")).toHaveLength(2);
  });
});
