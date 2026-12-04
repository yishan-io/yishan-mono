// @vitest-environment jsdom

import { initI18n } from "@renderer/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { DeleteProjectDialog } from "./DeleteProjectDialog";

const deleteProject = vi.hoisted(() => vi.fn());
vi.mock("../../mutations/projectMutations", () => ({ deleteProject }));

function Harness() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)}>
        Request
      </button>
      {isOpen ? <DeleteProjectDialog projectId="project" onClose={() => setIsOpen(false)} /> : null}
    </>
  );
}

beforeAll(async () => {
  await initI18n();
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("renders deletion failure, keeps confirmation pending, and clears error on retry and new request", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  deleteProject.mockRejectedValue(new Error("Delete unavailable"));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
      <Harness />
    </QueryClientProvider>,
  );
  const request = () => fireEvent.click(screen.getByText("Request"));
  const confirm = () =>
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete project" }));

  request();
  confirm();
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Delete unavailable"));
  expect(deleteProject).toHaveBeenCalledWith("project");
  let finish!: () => void;
  deleteProject.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  confirm();
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  await waitFor(() => expect(finish).toBeTypeOf("function"));
  finish();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  request();
  confirm();
  await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  request();
  expect(screen.queryByRole("alert")).toBeNull();
});
