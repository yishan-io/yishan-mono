// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentLimitsField } from "./AgentLimitsField";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

function Location() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{`${pathname}${search}`}</output>;
}

describe("AgentLimitsField", () => {
  afterEach(cleanup);

  it("closes the dialog and opens the project's agent limits", () => {
    const onLeave = vi.fn();
    render(
      <MemoryRouter>
        <AgentLimitsField projectId="p" onLeave={onLeave} />
        <Location />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "project.config.openAgentLimits" }));

    expect(onLeave).toHaveBeenCalled();
    expect(screen.getByTestId("location").textContent).toBe("/settings?tab=agentLimits&project=p");
  });
});
