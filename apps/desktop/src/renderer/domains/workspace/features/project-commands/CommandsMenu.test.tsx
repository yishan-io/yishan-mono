// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommandsMenu } from "./CommandsMenu";

const selected = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));

vi.mock("../../hooks/useSelectedWorkspace", () => ({ useSelectedWorkspace: () => selected.current }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

afterEach(() => {
  selected.current = {};
});

describe("CommandsMenu", () => {
  it("shows the run button for a project", () => {
    selected.current = { project: { id: "p", commands: [] }, workspaceId: "w" };
    render(<CommandsMenu onRun={vi.fn()} />);
    expect(screen.getByRole("button", { name: "project.commands.runAria" })).toBeTruthy();
  });

  it("shows nothing for a local folder, which has no commands", () => {
    selected.current = { project: undefined, workspaceId: "folder-1", isLocalFolder: true };
    const { container } = render(<CommandsMenu onRun={vi.fn()} />);
    expect(container.innerHTML).toBe("");
  });
});
