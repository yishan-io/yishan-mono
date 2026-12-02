// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { WORKSPACE_SETTINGS_STORE_STORAGE_KEY, workspaceSettingsStore } from "./workspaceSettingsStore";

describe("workspaceSettingsStore", () => {
  afterEach(() => {
    workspaceSettingsStore.setState({
      isDefaultContextEnabled: true,
      prefixMode: "none",
      customPrefix: "",
    });
    window.localStorage.clear();
  });

  it("defaults context to enabled", () => {
    expect(workspaceSettingsStore.getState().isDefaultContextEnabled).toBe(true);
  });

  it("persists default context toggle updates", () => {
    workspaceSettingsStore.getState().setDefaultContextEnabled(false);

    expect(window.localStorage.getItem(WORKSPACE_SETTINGS_STORE_STORAGE_KEY)).toContain(
      '"isDefaultContextEnabled":false',
    );
  });

  it("hydrates a persisted default context preference", () => {
    window.localStorage.setItem(
      WORKSPACE_SETTINGS_STORE_STORAGE_KEY,
      JSON.stringify({
        state: {
          isDefaultContextEnabled: false,
        },
        version: 0,
      }),
    );

    void workspaceSettingsStore.persist.rehydrate();

    expect(workspaceSettingsStore.getState().isDefaultContextEnabled).toBe(false);
  });

  it("persists branch prefix settings", () => {
    workspaceSettingsStore.getState().setPrefixMode("custom");
    workspaceSettingsStore.getState().setCustomPrefix("team-core");

    expect(window.localStorage.getItem(WORKSPACE_SETTINGS_STORE_STORAGE_KEY)).toContain('"prefixMode":"custom"');
    expect(window.localStorage.getItem(WORKSPACE_SETTINGS_STORE_STORAGE_KEY)).toContain('"customPrefix":"team-core"');
  });
});
