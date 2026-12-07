// @vitest-environment jsdom

import { buildWorkspace } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WorkspaceKindIcon } from "./WorkspaceKindIcon";

describe("WorkspaceKindIcon", () => {
  it("shows a local folder's chosen icon in its color", () => {
    const folder = buildWorkspace({ id: "f", kind: "folder", icon: "bot", color: "#40A02B" });
    const { container } = render(<WorkspaceKindIcon workspace={folder} />);
    const glyph = container.firstElementChild as HTMLElement;
    expect(getComputedStyle(glyph).color).toBe("rgb(64, 160, 43)");
    expect(container.querySelector("svg")).not.toBeNull();
  });

  it("draws a different glyph for another icon", () => {
    const bot = render(<WorkspaceKindIcon workspace={buildWorkspace({ id: "a", kind: "folder", icon: "bot" })} />);
    const plain = render(<WorkspaceKindIcon workspace={buildWorkspace({ id: "b", kind: "folder" })} />);
    expect(bot.container.innerHTML).not.toBe(plain.container.innerHTML);
  });
});
