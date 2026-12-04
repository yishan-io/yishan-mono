// @vitest-environment jsdom

import type { Tag } from "@shared/contracts/generated/daemon";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setMockTagCatalog } from "../../hooks/localTaskCatalogHooks.testUtils";
import { TagsEditor } from "./TagsEditor";

const createTag = vi.hoisted(() => vi.fn());
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("../../hooks/useLocalTaskMutation", () => ({
  useLocalTaskMutation: () => ({ mutateAsync: createTag }),
}));
vi.mock("../../hooks/useLocalTaskMutationState", async () => {
  return (await import("../../hooks/taskHubHooks.testUtils")).mockLocalTaskMutationStateHooks;
});
vi.mock("../../hooks/useLocalTaskCatalogs", async () => {
  return (await import("../../hooks/localTaskCatalogHooks.testUtils")).mockLocalTaskCatalogHooks;
});
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 36,
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, start: index * 36, size: 36 })),
    scrollToIndex: vi.fn(),
  }),
}));

const backend: Tag = { id: "tag-backend", key: "backend", name: "Backend", aliases: ["Backend"], color: null };
const frontend: Tag = { id: "tag-frontend", key: "frontend", name: "Frontend", aliases: ["Frontend"], color: null };

function renderEditor(tagIds: string[]) {
  const onTagIdsChange = vi.fn();
  const onError = vi.fn();
  render(<TagsEditor tagRefs={tagIds.map((id) => ({ id }))} onTagIdsChange={onTagIdsChange} onError={onError} />);
  fireEvent.click(screen.getByRole("button", { name: "localTask.tags.add" }));
  return { onTagIdsChange, onError };
}

function enterNewTag(name = "New") {
  const input = screen.getByRole("textbox", { name: "localTask.fields.tags" });
  fireEvent.change(input, { target: { value: name } });
  fireEvent.keyDown(input, { key: "Enter" });
}

describe("TagsEditor", () => {
  beforeEach(() => {
    createTag.mockReset().mockImplementation(async (name: string) => ({ ...backend, id: `new-${name}` }));
    setMockTagCatalog([frontend, backend]);
  });

  afterEach(cleanup);

  it("lists selected tags first and emits catalog IDs", async () => {
    const { onTagIdsChange } = renderEditor(["tag-backend"]);

    const options = screen.getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual(["Backend", "Frontend"]);
    fireEvent.click(options[1] as Element);
    await waitFor(() => expect(onTagIdsChange).toHaveBeenCalledWith(["tag-backend", "tag-frontend"]));
    expect(screen.getByRole("listbox")).toBeTruthy();
  });

  it("creates a new tag before emitting its ID", async () => {
    const { onTagIdsChange } = renderEditor([]);

    enterNewTag();
    await waitFor(() => expect(onTagIdsChange).toHaveBeenCalledWith(["new-New"]));
    expect(createTag).toHaveBeenCalledTimes(1);
  });

  it("does not create a tag for a selected ID the catalog does not list yet", async () => {
    const { onTagIdsChange } = renderEditor(["tag-pending"]);

    fireEvent.click(screen.getByRole("option", { name: "Frontend" }));
    await waitFor(() => expect(onTagIdsChange).toHaveBeenCalledWith(["tag-pending", "tag-frontend"]));
    expect(createTag).not.toHaveBeenCalled();
  });

  it("emits nothing when creation fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    createTag.mockRejectedValue(new Error("catalog unavailable"));
    const { onTagIdsChange, onError } = renderEditor([]);

    enterNewTag();
    await waitFor(() => expect(onError).toHaveBeenCalledWith("catalog unavailable"));
    expect(onTagIdsChange).not.toHaveBeenCalled();
  });

  it("deselects a tag with the keyboard", async () => {
    const { onTagIdsChange } = renderEditor(["tag-backend", "tag-frontend"]);
    const input = screen.getByRole("textbox", { name: "localTask.fields.tags" });

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(onTagIdsChange).toHaveBeenCalledWith(["tag-backend"]));
  });

  it("opens the color picker for a created tag, and keeps the name when creation fails", async () => {
    renderEditor([]);
    enterNewTag();
    fireEvent.click(await screen.findByRole("button", { name: "localTask.tags.color.blue", hidden: true }));
    await waitFor(() => expect(createTag).toHaveBeenLastCalledWith({ id: "new-New", color: "#3B82F6" }));
    cleanup();

    vi.spyOn(console, "error").mockImplementation(() => {});
    createTag.mockRejectedValue(new Error("offline"));
    const { onError } = renderEditor([]);
    enterNewTag();
    await waitFor(() => expect(onError).toHaveBeenCalledWith("offline"));
    expect(screen.getByDisplayValue("New")).toBeTruthy();
  });

  it.each([
    ["blank", "  ", []],
    ["too long", "a".repeat(33), []],
    ["already listed", "Backend", []],
    ["selected in another case", "backend", ["tag-backend"]],
    ["over the tag limit", "New", Array.from({ length: 12 }, (_, index) => `tag-${index}`)],
  ])("does not create a tag that is %s", (_name, name, tagIds) => {
    renderEditor(tagIds);
    enterNewTag(name);
    expect(createTag).not.toHaveBeenCalled();
  });

  it("creates a trimmed, NFC-normalized tag at the length limit", async () => {
    renderEditor([]);
    enterNewTag(`  e\u0301${"🧪".repeat(31)}  `);
    await waitFor(() => expect(createTag).toHaveBeenCalledWith(`é${"🧪".repeat(31)}`));
  });

  it("selects an existing tag the daemon answers with only once", async () => {
    createTag.mockResolvedValue(backend);
    const { onTagIdsChange } = renderEditor(["tag-backend"]);
    enterNewTag("Back end");
    await waitFor(() => expect(onTagIdsChange).toHaveBeenCalledWith(["tag-backend"]));
  });
});
