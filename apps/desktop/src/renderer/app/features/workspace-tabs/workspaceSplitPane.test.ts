import { describe, expect, it } from "vitest";
import type { Tab } from "../../state/tabs";
import { toTabBarDescriptor } from "./workspaceSplitPane";

const base = { id: "t", workspaceId: "w", title: "a.ts", pinned: false };

describe("toTabBarDescriptor", () => {
  it("shows a session tab's modified and preview marks", () => {
    const tab: Tab = { ...base, kind: "file", modified: true, preview: true };

    expect(toTabBarDescriptor(tab)).toMatchObject({ isDirty: true, isTemporary: true });
  });

  it("shows media previews as previews too", () => {
    const tab: Tab = { ...base, kind: "media", preview: true };

    expect(toTabBarDescriptor(tab)).toMatchObject({ isDirty: false, isTemporary: true });
  });

  it("shows diff previews as previews too", () => {
    const tab: Tab = { ...base, kind: "diff", preview: true };

    expect(toTabBarDescriptor(tab)).toMatchObject({ isDirty: false, isTemporary: true });
  });

  it("marks other tabs as neither", () => {
    const tab: Tab = { ...base, kind: "browser" };

    expect(toTabBarDescriptor(tab)).toMatchObject({ isDirty: false, isTemporary: false });
  });
});
