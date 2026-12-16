// @vitest-environment jsdom

import { renderWithAppTheme } from "@renderer/testing/renderWithAppTheme";
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectFilter } from "./ProjectFilter";

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string) => {
      const translations: Record<string, string> = {
        "project.actions.pin": "Pin projects",
        "project.pin.actions.all": "All",
        "project.pin.searchPlaceholder": "Search projects",
        "project.pin.searchAriaLabel": "Search projects",
        "project.pin.sections.hirarchy": "Hierarchy",
        "project.pin.sections.projects": "Projects",
        "project.pin.hierarchy.byProject": "By project",
        "project.pin.hierarchy.byNode": "By node",
      };

      return translations[key] ?? key;
    },
  }),
}));

afterEach(() => {
  vi.clearAllMocks();
});

describe("ProjectFilter", () => {
  it("disables paper background image so arrow color matches in dark theme", () => {
    renderWithAppTheme(<ProjectFilter />);

    fireEvent.click(screen.getByRole("button", { name: "Pin projects" }));

    const paper = document.querySelector(".MuiPopover-paper") as HTMLElement | null;
    expect(paper).toBeTruthy();
    expect(paper?.style.backgroundImage).toBe("none");
  });
});
