// @vitest-environment jsdom

import { getProjects, getVisibleProjectIds } from "@renderer/domains/project";
import { seedProjects } from "@renderer/domains/project/state/projectStore.testUtils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PROJECT_COLOR_PRESETS, PROJECT_ICON_IDS } from "../ui/projectIconPresets";
import { pickRandomProjectColor, pickRandomProjectIcon, projectStore } from "./projectStore";

const initialProjectStoreState = projectStore.getState();

afterEach(() => {
  projectStore.setState(initialProjectStoreState, true);
  localStorage.clear();
});

describe("projectStore", () => {
  it("creates a project and selects it via the command path", () => {
    projectStore.getState().createProject({
      name: "Repo 1",
      source: "local",
      path: "/tmp/repo-1",
      organizationId: "org-1",
      backendProject: {
        id: "repo-1",
        name: "Repo 1",
        localPath: "/tmp/repo-1",
        worktreePath: "/tmp/repo-1",
        contextEnabled: true,
        sourceType: "git-local",
      },
    });

    const state = projectStore.getState();
    expect(state.projects.map((p) => p.id)).toEqual(["repo-1"]);
    expect(state.displayProjectIds).toContain("repo-1");
  });

  it("recomputes the shown projects from each project's hidden flag", () => {
    seedProjects([
      { id: "repo-1", name: "Repo 1", hidden: false },
      { id: "repo-2", name: "Repo 2", hidden: false },
    ]);

    projectStore.getState().setProjectsHidden({ "repo-1": true });

    expect(getVisibleProjectIds()).toEqual(["repo-2"]);
    expect(getProjects()[0]?.hidden).toBe(true);
  });

  it("persists only client preferences, never project data or visibility", () => {
    projectStore.getState().setProjectsHidden({});
    projectStore.getState().setLastUsedExternalAppId("org-1", "cursor");

    const persisted = JSON.parse(localStorage.getItem("yishan-project-store") ?? "{}").state;
    expect(Object.keys(persisted).sort()).toEqual(["lastUsedExternalAppId", "organizationPreferencesById"]);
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

    expect(projectStore.getState().lastUsedExternalAppId).toBe("cursor");
    expect(projectStore.getState().organizationPreferencesById?.["org-1"]?.lastUsedExternalAppId).toBe("cursor");
  });
});

describe("project icon/color default policy", () => {
  it("picks an icon id from the available presets", () => {
    expect(PROJECT_ICON_IDS).toContain(getProjects()[0]?.icon ?? pickRandomProjectIcon());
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
