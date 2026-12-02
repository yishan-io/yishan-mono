// @vitest-environment jsdom

import { sessionStore } from "@renderer/domains/session";
import { PROJECT_COLOR_PRESETS, PROJECT_ICON_IDS } from "@renderer/ui/project/projectIconPresets";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getLastUsedExternalAppId } from "./projectLookups";
import { pickRandomProjectColor, pickRandomProjectIcon, projectStore } from "./projectStore";

const initialProjectStoreState = projectStore.getState();

afterEach(() => {
  projectStore.setState(initialProjectStoreState, true);
  localStorage.clear();
});

describe("projectStore", () => {
  it("reads the external app last used in the selected organization", () => {
    projectStore.getState().setLastUsedExternalAppId("org-1", "cursor");
    projectStore.getState().setLastUsedExternalAppId("org-2", "vscode");

    sessionStore.setState({ selectedOrganizationId: "org-1" });
    expect(getLastUsedExternalAppId()).toBe("cursor");
    sessionStore.setState({ selectedOrganizationId: "org-2" });
    expect(getLastUsedExternalAppId()).toBe("vscode");
    sessionStore.setState({ selectedOrganizationId: undefined });
    expect(getLastUsedExternalAppId()).toBeUndefined();
  });

  it("persists only client preferences, never project data or visibility", () => {
    projectStore.getState().setLastUsedExternalAppId("org-1", "cursor");

    const persisted = JSON.parse(localStorage.getItem("yishan-project-store") ?? "{}").state;
    expect(Object.keys(persisted).sort()).toEqual(["organizationPreferencesById"]);
  });
});

describe("organization-scoped client preferences", () => {
  it("stores the last-used external app in its organization preference", () => {
    projectStore.setState({
      organizationPreferencesById: {
        "org-1": {},
      },
    });

    (projectStore.getState().setLastUsedExternalAppId as unknown as (organizationId: string, appId: "cursor") => void)(
      "org-1",
      "cursor",
    );

    expect(projectStore.getState().organizationPreferencesById?.["org-1"]?.lastUsedExternalAppId).toBe("cursor");
  });
});

describe("project icon/color default policy", () => {
  it("picks an icon id from the available presets", () => {
    expect(PROJECT_ICON_IDS).toContain(pickRandomProjectIcon());
    expect(PROJECT_ICON_IDS).toContain(pickRandomProjectIcon());
  });

  it("picks a color from the curated palette", () => {
    expect(PROJECT_COLOR_PRESETS).toContain(pickRandomProjectColor());
  });

  it("defaults to the first preset when Math.random returns 0", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    expect(pickRandomProjectIcon()).toBe(PROJECT_ICON_IDS[0]);
    expect(pickRandomProjectColor()).toBe(PROJECT_COLOR_PRESETS[0]);
    vi.restoreAllMocks();
  });

  it("defaults to the last preset when Math.random is near 1", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.999999);
    expect(pickRandomProjectIcon()).toBe(PROJECT_ICON_IDS[PROJECT_ICON_IDS.length - 1]);
    expect(pickRandomProjectColor()).toBe(PROJECT_COLOR_PRESETS[PROJECT_COLOR_PRESETS.length - 1]);
    vi.restoreAllMocks();
  });
});
