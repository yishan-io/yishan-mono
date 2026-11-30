import { describe, expect, it } from "vitest";
import type { WorkbenchTab } from "../../tabs";
import { toTabBarDescriptor } from "./workspaceSplitPane";

const base = { id: "t", workspaceId: "w", title: "a.ts", pinned: false };

describe("toTabBarDescriptor", () => {
  it("shows a session tab's modified and preview marks", () => {
    const tab: WorkbenchTab = { ...base, kind: "file", data: {}, modified: true, preview: true };

    expect(toTabBarDescriptor(tab)).toMatchObject({ isDirty: true, isTemporary: true });
  });

  it("shows media previews as previews too", () => {
    const tab: WorkbenchTab = { ...base, kind: "media", data: {}, preview: true };

    expect(toTabBarDescriptor(tab)).toMatchObject({ isDirty: false, isTemporary: true });
  });

  it("keeps a diff tab's own temporary flag", () => {
    const tab: WorkbenchTab = { ...base, kind: "diff", data: { path: "a.ts", isTemporary: true } };

    expect(toTabBarDescriptor(tab)).toMatchObject({ isDirty: false, isTemporary: true });
  });

  it("marks other tabs as neither", () => {
    const tab: WorkbenchTab = { ...base, kind: "browser", data: { url: "" } };

    expect(toTabBarDescriptor(tab)).toMatchObject({ isDirty: false, isTemporary: false });
  });
});
