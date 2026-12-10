/**
 * @vitest-environment jsdom
 */

import { TabsProvider, inertTabsApi } from "@renderer/app/contracts/tabs";
import { render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { VditorFileEditor } from "./VditorFileEditor";

type LinkClick = (url: string, inOppositePane: boolean) => void;

const mocks = vi.hoisted(() => ({
  openMarkdownLink: vi.fn(),
  onLinkClick: null as LinkClick | null,
}));

vi.mock("../../markdown-preview/openMarkdownLink", () => ({ openMarkdownLink: mocks.openMarkdownLink }));

vi.mock("./vditorEditor", () => ({
  createVditorEditor: vi.fn((_root: HTMLElement, options: { onLinkClick?: LinkClick }) => {
    mocks.onLinkClick = options.onLinkClick ?? null;
    return Promise.resolve({
      vditor: { setTheme: vi.fn() },
      getValue: () => "",
      setValue: vi.fn(),
      flush: () => "",
      destroy: vi.fn(),
      setReadOnly: vi.fn(),
    });
  }),
}));

describe("VditorFileEditor links", () => {
  beforeEach(() => {
    mocks.openMarkdownLink.mockReset();
    mocks.onLinkClick = null;
  });

  it("opens a clicked link as MarkdownPreview does, beside the editor on Cmd/Ctrl+click", async () => {
    const tabs = { ...inertTabsApi, openInOppositePane: vi.fn() };
    render(
      <TabsProvider value={tabs}>
        <VditorFileEditor path="/links.md" content="" isDeleted={false} isDark={false} onContentChange={vi.fn()} />
      </TabsProvider>,
    );
    await waitFor(() => expect(mocks.onLinkClick).not.toBeNull());

    mocks.onLinkClick?.("https://example.com", false);
    mocks.onLinkClick?.("https://example.com/b", true);

    expect(mocks.openMarkdownLink).toHaveBeenNthCalledWith(1, "https://example.com", undefined);
    expect(mocks.openMarkdownLink).toHaveBeenNthCalledWith(2, "https://example.com/b", tabs);
  });
});
