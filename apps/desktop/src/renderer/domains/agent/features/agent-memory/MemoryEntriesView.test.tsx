import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { MemoryChangeView, MemoryEntryView } from "@yishan-io/core/daemon/generated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryEntriesView } from "./MemoryEntriesView";
import { groupMemoryBatches } from "./memoryBatches";

const mocked = vi.hoisted(() => ({
  list: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
  history: vi.fn(),
  undo: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@renderer/domains/workspace", () => ({
  isGitProject: (project: { sourceType: string }) => project.sourceType !== "folder",
  useProjects: () => [
    { id: "p1", name: "Yishan", sourceType: "git", contextEnabled: true },
    { id: "p2", name: "No context", sourceType: "git", contextEnabled: false },
    { id: "p3", name: "Notes", sourceType: "folder", contextEnabled: false },
  ],
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "memory.list": mocked.list,
    "memory.save": mocked.save,
    "memory.delete": mocked.remove,
    "memory.history": mocked.history,
    "memory.undo": mocked.undo,
  })),
);

function entry(slug: string, title: string): MemoryEntryView {
  return {
    slug,
    type: "decision",
    title,
    created: "2026-12-01",
    updated: "2026-12-04",
    source: "extraction: ys session s1",
    status: "active",
    pinned: false,
    body: `${title}.`,
  };
}

function change(id: number, batchId: string, op: string, extra: Partial<MemoryChangeView> = {}): MemoryChangeView {
  return {
    id,
    batchId,
    at: 1_764_000_000_000,
    actor: "extraction",
    op,
    slug: `e${id}`,
    before: "",
    after: "",
    ...extra,
  };
}

describe("MemoryEntriesView", () => {
  beforeEach(() => {
    mocked.list.mockImplementation(async ({ scope }: { scope: string }) =>
      scope === "project" ? [entry("squash", "Squash merge on main")] : [entry("bun", "Use bun")],
    );
    mocked.save.mockResolvedValue(entry("squash", "Squash merge PRs"));
    mocked.remove.mockResolvedValue({ ok: true });
    mocked.history.mockResolvedValue([change(2, "b2", "supersede"), change(1, "b2", "create")]);
    mocked.undo.mockResolvedValue({ batchId: "b3" });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("lists the personal entries, then a project's, leaving out git projects without context", async () => {
    renderWithQueryClient(<MemoryEntriesView />);
    expect(await screen.findByText("Use bun")).toBeTruthy();
    expect(mocked.list).toHaveBeenCalledWith({ scope: "user", includeSuperseded: false });

    fireEvent.mouseDown(screen.getByRole("combobox", { name: "settings.memory.entries.scope" }));
    const options = within(screen.getByRole("listbox"));
    expect(options.queryByText("No context")).toBeNull();
    expect(options.getByText("Notes")).toBeTruthy();
    fireEvent.click(options.getByText("Yishan"));

    expect(await screen.findByText("Squash merge on main")).toBeTruthy();
    expect(mocked.list).toHaveBeenCalledWith({ scope: "project", projectId: "p1", includeSuperseded: false });
  });

  it("saves an edited entry under its slug", async () => {
    renderWithQueryClient(<MemoryEntriesView />);
    fireEvent.click(await screen.findByText("Use bun"));
    fireEvent.change(screen.getByLabelText("settings.memory.entries.titleLabel"), {
      target: { value: "Use bun, never npm" },
    });
    fireEvent.click(screen.getByRole("button", { name: "settings.memory.entries.save" }));

    await waitFor(() => {
      expect(mocked.save).toHaveBeenCalledWith({
        scope: "user",
        slug: "bun",
        type: "decision",
        title: "Use bun, never npm",
        body: "Use bun.",
        pinned: false,
      });
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("deletes an entry", async () => {
    renderWithQueryClient(<MemoryEntriesView />);
    fireEvent.click(await screen.findByText("Use bun"));
    fireEvent.click(screen.getByRole("button", { name: "settings.memory.entries.delete" }));
    await waitFor(() => expect(mocked.remove).toHaveBeenCalledWith({ scope: "user", slug: "bun" }));
  });

  it("undoes a batch from the history", async () => {
    renderWithQueryClient(<MemoryEntriesView />);
    fireEvent.click(screen.getByRole("button", { name: "settings.memory.history.open" }));
    fireEvent.click(await screen.findByRole("button", { name: "settings.memory.history.undo" }));
    await waitFor(() => expect(mocked.undo).toHaveBeenCalledWith({ batchId: "b2" }));
  });
});

describe("groupMemoryBatches", () => {
  it("groups changes by batch and offers undo while something is not undone", () => {
    const batches = groupMemoryBatches([
      change(4, "undo1", "undo", { actor: "undo", undoes: 3 }),
      change(3, "b2", "update", { undoneBy: 4 }),
      change(2, "b1", "update"),
      change(1, "b1", "create", { undoneBy: 9 }),
    ]);
    expect(batches.map((batch) => [batch.batchId, batch.changes.length, batch.undoable])).toEqual([
      ["undo1", 1, true],
      ["b2", 1, false],
      ["b1", 2, true],
    ]);
  });
});
