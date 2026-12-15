// @vitest-environment jsdom

import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useSelectableProjects } from "./projectLookups";
import { resetSeededProjects, seedProjects } from "./workspaceData.testUtils";

describe("useSelectableProjects", () => {
  afterEach(() => {
    cleanup();
    resetSeededProjects();
  });

  function ids(selectedProjectId?: string | null) {
    return renderHook(() => useSelectableProjects(selectedProjectId)).result.current.map((project) => project.id);
  }

  it("offers only the projects that are not hidden", () => {
    seedProjects([{ id: "visible-1" }, { id: "hidden-1", hidden: true }, { id: "visible-2" }]);
    expect(ids()).toEqual(["visible-1", "visible-2"]);
    expect(ids("visible-2")).toEqual(["visible-1", "visible-2"]);
  });

  it("keeps a hidden selected project in its stored place", () => {
    seedProjects([{ id: "visible-1" }, { id: "hidden-1", hidden: true }, { id: "visible-2" }]);
    expect(ids("hidden-1")).toEqual(["visible-1", "hidden-1", "visible-2"]);
  });
});
