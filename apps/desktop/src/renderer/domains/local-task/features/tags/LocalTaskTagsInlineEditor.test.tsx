// @vitest-environment jsdom

import type { Tag } from "@shared/contracts/generated/daemon";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocalTaskTagsInlineEditor } from "./LocalTaskTagsInlineEditor";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("../../hooks/useLocalTaskMutations", () => ({
  useUpdateLocalTaskTagColor: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 36,
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, start: index * 36, size: 36 })),
    scrollToIndex: vi.fn(),
  }),
}));

const backend: Tag = { id: "tag-backend", key: "backend", name: "Backend", aliases: ["Backend"], color: null };
const frontend: Tag = { id: "tag-frontend", key: "frontend", name: "Frontend", aliases: ["Frontend"], color: null };

function renderEditor(
  tagIds: string[],
  onCreateTag = vi.fn(async (name: string) => ({ ...backend, id: `new-${name}` })),
) {
  const onTagIdsChange = vi.fn();
  render(
    <LocalTaskTagsInlineEditor
      tagRefs={tagIds.map((id) => ({ id }))}
      tagCatalog={[frontend, backend]}
      onTagIdsChange={onTagIdsChange}
      onCreateTag={onCreateTag}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "localTask.tags.add" }));
  return { onTagIdsChange, onCreateTag };
}

function enterNewTag() {
  const input = screen.getByRole("textbox", { name: "localTask.fields.tags" });
  fireEvent.change(input, { target: { value: "New" } });
  fireEvent.keyDown(input, { key: "Enter" });
}

describe("LocalTaskTagsInlineEditor", () => {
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
    const { onTagIdsChange, onCreateTag } = renderEditor([]);

    enterNewTag();
    await waitFor(() => expect(onTagIdsChange).toHaveBeenCalledWith(["new-New"]));
    expect(onCreateTag).toHaveBeenCalledTimes(1);
  });

  it("does not create a tag for a selected ID the catalog does not list yet", async () => {
    const { onTagIdsChange, onCreateTag } = renderEditor(["tag-pending"]);

    fireEvent.click(screen.getByRole("option", { name: "Frontend" }));
    await waitFor(() => expect(onTagIdsChange).toHaveBeenCalledWith(["tag-pending", "tag-frontend"]));
    expect(onCreateTag).not.toHaveBeenCalled();
  });

  it("emits nothing when creation fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onCreateTag = vi.fn(async () => Promise.reject(new Error("catalog unavailable")));
    const { onTagIdsChange } = renderEditor([], onCreateTag);

    enterNewTag();
    await waitFor(() => expect(console.error).toHaveBeenCalled());
    expect(onTagIdsChange).not.toHaveBeenCalled();
  });
});
