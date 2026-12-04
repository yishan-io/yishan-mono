// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { useFoldedProjects } from "./useFoldedProjects";

it("folds and unfolds projects", () => {
  const { result } = renderHook(() => useFoldedProjects());
  expect(result.current.foldedProjectIds).toEqual([]);

  act(() => {
    result.current.setProjectFolded("project-1", true);
    result.current.setProjectFolded("project-2", true);
    result.current.setProjectFolded("project-2", true);
  });

  expect(result.current.foldedProjectIds).toEqual(["project-1", "project-2"]);

  act(() => result.current.setProjectFolded("project-1", false));
  expect(result.current.foldedProjectIds).toEqual(["project-2"]);
});
