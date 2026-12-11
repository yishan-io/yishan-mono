// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Task } from "@yishan-io/core/daemon/generated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExternalLinkField } from "./ExternalLinkField";

const mocks = vi.hoisted(() => ({ openLink: vi.fn(), updateLocalTask: vi.fn() }));

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@renderer/domains/browser", () => ({ openLink: mocks.openLink }));
vi.mock("../../hooks/useLocalTaskMutationState", async () => {
  return (await import("../../hooks/taskHubHooks.testUtils")).mockLocalTaskMutationStateHooks;
});
vi.mock("../../hooks/useLocalTaskMutation", async () =>
  (await import("../../hooks/mutationHooksMock.testUtils")).mutationHooksFrom({
    updateLocalTask: mocks.updateLocalTask,
  }),
);

const link = "https://linear.app/acme/issue/ENG-1";
const task: Task = {
  id: "task-1",
  projectId: null,
  title: "Task",
  description: "",
  status: "new",
  priority: "medium",
  createdAt: "",
  updatedAt: "",
  completedAt: null,
  externalUrl: link,
  hasActiveWorkspace: false,
  tags: [],
  tagRefs: [],
};

function editInput() {
  return screen.getByRole("textbox", { name: "localTask.fields.externalUrl" });
}

describe("ExternalLinkField", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("opens the link through openLink", () => {
    render(<ExternalLinkField task={task} />);

    fireEvent.click(screen.getByRole("button", { name: "linear.app/acme/issue/ENG-1" }));

    expect(mocks.openLink).toHaveBeenCalledExactlyOnceWith({ url: link });
  });

  it("saves a new http(s) link and refuses other schemes", () => {
    render(<ExternalLinkField task={{ ...task, externalUrl: null }} />);
    fireEvent.click(screen.getByRole("button", { name: "localTask.externalUrl.add" }));

    fireEvent.change(editInput(), { target: { value: "javascript:alert(1)" } });
    fireEvent.keyDown(editInput(), { key: "Enter" });
    expect(screen.getByText("localTask.externalUrl.invalid")).toBeTruthy();
    expect(mocks.updateLocalTask).not.toHaveBeenCalled();

    fireEvent.change(editInput(), { target: { value: " https://github.com/acme/app/issues/7 " } });
    fireEvent.keyDown(editInput(), { key: "Enter" });
    expect(mocks.updateLocalTask).toHaveBeenCalledExactlyOnceWith("task-1", {
      externalUrl: "https://github.com/acme/app/issues/7",
    });
  });

  it("clears the link when the input is emptied", () => {
    render(<ExternalLinkField task={task} />);
    fireEvent.click(screen.getByRole("button", { name: "localTask.externalUrl.edit" }));

    fireEvent.change(editInput(), { target: { value: "" } });
    fireEvent.blur(editInput());

    expect(mocks.updateLocalTask).toHaveBeenCalledExactlyOnceWith("task-1", { externalUrl: "" });
  });

  it("cancels editing on Escape without saving", () => {
    render(<ExternalLinkField task={task} />);
    fireEvent.click(screen.getByRole("button", { name: "localTask.externalUrl.edit" }));

    fireEvent.change(editInput(), { target: { value: "https://other.example/1" } });
    fireEvent.keyDown(editInput(), { key: "Escape" });

    expect(mocks.updateLocalTask).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "linear.app/acme/issue/ENG-1" })).toBeTruthy();
  });
});
