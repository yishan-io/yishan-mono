// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CreateProjectFormView } from "./CreateProjectFormView";

const mocked = vi.hoisted(() => {
  const createProject = vi.fn();
  const openLocalFolderDialog = vi.fn();

  return {
    createProject,
    openLocalFolderDialog,
  };
});

vi.mock("@renderer/transport/host/bridge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/transport/host/bridge")>()),
  getDesktopHostBridge: () => ({
    window: {
      pickFolder: (input?: { startingFolder?: unknown }) => mocked.openLocalFolderDialog(input?.startingFolder),
    },
  }),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("../../commands/createProject", () => ({ createProject: mocked.createProject }));

function renderForm(props: { onCreated?: () => void } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <CreateProjectFormView submitLabel="Create" onCreated={props.onCreated ?? vi.fn()} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("CreateProjectFormView", () => {
  it("prefills a task prefix from the project name and sends it when creating", async () => {
    mocked.openLocalFolderDialog.mockResolvedValueOnce("/tmp/plain-folder");
    mocked.createProject.mockResolvedValueOnce(undefined);

    renderForm();

    fireEvent.click(screen.getByRole("button", { name: "project.form.chooseFolder" }));
    await screen.findByDisplayValue("/tmp/plain-folder");

    expect((screen.getByRole("textbox", { name: "project.form.taskPrefix" }) as HTMLInputElement).value).toBe("PLAIN");

    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => {
      expect(mocked.createProject).toHaveBeenCalledWith({
        name: "plain-folder",
        taskPrefix: "PLAIN",
        path: "/tmp/plain-folder",
        gitUrl: "",
      });
    });
  });

  it("accepts a non-git folder without a path error and enables Create", async () => {
    mocked.openLocalFolderDialog.mockResolvedValueOnce("/tmp/plain-folder");

    renderForm();

    const chooseFolderButton = screen.getByRole("button", { name: "project.form.chooseFolder" });
    fireEvent.click(chooseFolderButton);

    await screen.findByDisplayValue("/tmp/plain-folder");

    expect(screen.queryByText("project.form.notAGitRepo")).toBeNull();

    const createButton = screen.getByRole("button", { name: "Create" }) as HTMLButtonElement;
    expect(createButton.disabled).toBe(false);
  });

  it("shows why the project was not created and keeps the form", async () => {
    mocked.openLocalFolderDialog.mockResolvedValueOnce("/tmp/plain-folder");
    mocked.createProject.mockRejectedValueOnce(new Error("Prefix is taken"));
    const onCreated = vi.fn();
    renderForm({ onCreated });

    fireEvent.click(screen.getByRole("button", { name: "project.form.chooseFolder" }));
    await screen.findByDisplayValue("/tmp/plain-folder");
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Prefix is taken");
    expect(screen.getByDisplayValue("/tmp/plain-folder")).toBeTruthy();
    expect(onCreated).not.toHaveBeenCalled();
  });
});
