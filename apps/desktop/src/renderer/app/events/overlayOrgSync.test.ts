import { sessionStore } from "@renderer/domains/session";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { layoutStore } from "../state/layoutStore";
import { startOverlayOrgSync } from "./overlayOrgSync";

const initialSession = sessionStore.getState();
const initialLayout = layoutStore.getState();
let stop = () => {};

beforeEach(() => {
  stop = startOverlayOrgSync();
});

afterEach(() => {
  stop();
  sessionStore.setState(initialSession, true);
  layoutStore.setState(initialLayout, true);
});

describe("startOverlayOrgSync", () => {
  it("closes the overlay when another organization is selected", () => {
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    layoutStore.setState({ overlayPanel: "tasks" });

    sessionStore.setState({ selectedOrganizationId: "org-2" });

    expect(layoutStore.getState().overlayPanel).toBeNull();
  });

  it("keeps the overlay when the first organization is selected", () => {
    sessionStore.setState({ selectedOrganizationId: undefined });
    layoutStore.setState({ overlayPanel: "tasks" });

    sessionStore.setState({ selectedOrganizationId: "org-1" });

    expect(layoutStore.getState().overlayPanel).toBe("tasks");
  });
});
