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
    selected.current = { project: { id: "p", commands: [] }, workspaceId: "w", isGit: true };
    render(<CommandsMenu onRun={vi.fn()} />);
    expect(screen.getByRole("button", { name: "project.commands.runAria" })).toBeTruthy();
  });

  it("shows nothing for a folder project, which has no commands", () => {
    selected.current = { project: { id: "notes", commands: [] }, workspaceId: "notes-primary", isGit: false };
    const { container } = render(<CommandsMenu onRun={vi.fn()} />);
    expect(container.innerHTML).toBe("");
  });
});
