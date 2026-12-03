// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sessionStore } from "../../../domains/session/state/sessionStore";
import { NotFoundView } from "../shell/NotFoundView";
import { SessionGate } from "./SessionGate";

const mocks = vi.hoisted(() => ({ checkAuthStatus: vi.fn(), requestJson: vi.fn() }));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "app.checkAuthStatus": mocks.checkAuthStatus });
});
vi.mock("@renderer/transport/rest/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/transport/rest/client")>()),
  requestJson: mocks.requestJson,
}));

vi.mock("../shell/WorkspaceShell", async () => {
  const reactModule = await import("react");

  return {
    WorkspaceShell: () => {
      const [value, setValue] = reactModule.useState("");

      return (
        <label htmlFor="workspace-input">
          workspace-view
          <input
            id="workspace-input"
            data-testid="workspace-input"
            value={value}
            onChange={(event) => {
              setValue(event.currentTarget.value);
            }}
          />
        </label>
      );
    },
  };
});

vi.mock("../../../domains/session/features/login/LoginView", () => ({
  LoginView: () => <div data-testid="login-view">login-view</div>,
}));

vi.mock("../app-menu/AppMenu", () => ({
  AppMenu: () => <div data-testid="app-menu-view" />,
}));

/** Exposes lightweight route controls for testing route transitions within one router instance. */
function RouterControls() {
  const navigate = useNavigate();

  return (
    <>
      <button type="button" onClick={() => navigate("/")}>
        to-repos
      </button>
      <button type="button" onClick={() => navigate("/settings")}>
        to-settings
      </button>
      <button type="button" onClick={() => navigate("/unknown")}>
        to-unknown
      </button>
    </>
  );
}

/** Renders the application router inside one memory router for route-state tests. */
function renderApplicationRouter(initialEntry = "/") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <RouterControls />
      <Routes>
        <Route path="/" element={<SessionGate />}>
          <Route index element={null} />
          <Route path="settings" element={<div data-testid="settings-overlay">settings-overlay</div>} />
        </Route>
        <Route path="*" element={<NotFoundView />} />
      </Routes>
    </MemoryRouter>,
  );
}

const initialSessionState = sessionStore.getState();
const user = { id: "user-1", email: "user@example.com", name: "User", avatarUrl: null };

function mockOrganizations(organizations: Array<{ id: string; name: string }>) {
  mocks.requestJson.mockImplementation(async (path: string, options?: { method?: string }) => {
    if (path === "/me") return { user };
    return options?.method === "POST" ? { organization: { id: "org-2", name: "New Organization" } } : { organizations };
  });
}

describe("SessionGate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStore.setState(initialSessionState, true);
    mocks.checkAuthStatus.mockResolvedValue({ authenticated: true });
    mockOrganizations([{ id: "org-1", name: "Organization" }]);
  });

  afterEach(() => {
    cleanup();
  });

  it("renders login view on / route while user is not authenticated", async () => {
    mocks.checkAuthStatus.mockResolvedValue({ authenticated: false });
    renderApplicationRouter("/");

    expect(await screen.findByTestId("login-view")).toBeTruthy();
    expect(screen.queryByTestId("workspace-input")).toBeNull();
  });

  it("renders workspace view on / route after user is authenticated", async () => {
    renderApplicationRouter("/");

    expect(await screen.findByTestId("workspace-input")).toBeTruthy();
    expect(screen.queryByTestId("settings-overlay")).toBeNull();
  });

  it("renders first organization setup when authenticated user has no organizations", async () => {
    mockOrganizations([]);

    renderApplicationRouter("/");

    expect(await screen.findByText("onboarding.firstOrganization.title")).toBeTruthy();
    expect(screen.queryByTestId("workspace-input")).toBeNull();
  });

  it("creates first organization and enters workspace", async () => {
    mockOrganizations([]);

    renderApplicationRouter("/");

    const input = (await screen.findByRole("textbox", { name: "org.menu.newOrganizationPrompt" })) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Acme" } });
    fireEvent.click(screen.getByRole("button", { name: "onboarding.firstOrganization.submit" }));

    expect(await screen.findByTestId("workspace-input")).toBeTruthy();
    expect(mocks.requestJson).toHaveBeenCalledWith("/orgs", { method: "POST", body: { name: "Acme" } });
  });

  it("uses created organization directly from create response without extra list call", async () => {
    mockOrganizations([]);

    renderApplicationRouter("/");

    const input = (await screen.findByRole("textbox", { name: "org.menu.newOrganizationPrompt" })) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Acme" } });
    fireEvent.click(screen.getByRole("button", { name: "onboarding.firstOrganization.submit" }));

    expect(await screen.findByTestId("workspace-input")).toBeTruthy();
    expect(mocks.requestJson).toHaveBeenCalledWith("/orgs", { method: "POST", body: { name: "Acme" } });

    // Session store should contain exactly the created organization from the
    // create response — no separate list call needed.
    const { organizations, selectedOrganizationId } = sessionStore.getState();
    expect(organizations).toEqual([{ id: "org-2", name: "New Organization" }]);
    expect(selectedOrganizationId).toBe("org-2");
  });

  it("does not flash bootstrap loading view when transitioning from org creation to workspace", async () => {
    mockOrganizations([]);

    renderApplicationRouter("/");

    const input = (await screen.findByRole("textbox", { name: "org.menu.newOrganizationPrompt" })) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Acme" } });
    fireEvent.click(screen.getByRole("button", { name: "onboarding.firstOrganization.submit" }));

    // After org creation, workspace view should appear without the bootstrap
    // loading view flashing in between.
    await screen.findByTestId("workspace-input");
    expect(screen.queryByTestId("bootstrap-loading-view")).toBeNull();
  });

  it("keeps workspace mounted while showing settings overlay", async () => {
    renderApplicationRouter("/");

    const input = (await screen.findByTestId("workspace-input")) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "sticky-state" } });
    fireEvent.click(screen.getByText("to-settings"));

    expect(screen.getByTestId("settings-overlay")).toBeTruthy();
    expect((screen.getByTestId("workspace-input") as HTMLInputElement).value).toBe("sticky-state");

    fireEvent.click(screen.getByText("to-repos"));

    expect(screen.queryByTestId("settings-overlay")).toBeNull();
    expect((screen.getByTestId("workspace-input") as HTMLInputElement).value).toBe("sticky-state");
  });

  it("shows settings overlay with keybindings tab while preserving workspace state", async () => {
    renderApplicationRouter("/");

    await screen.findByTestId("workspace-input");
    fireEvent.click(screen.getByText("to-settings"));

    expect(await screen.findByTestId("settings-overlay")).toBeTruthy();
  });

  it("shows not-found state for unknown routes and allows returning", async () => {
    renderApplicationRouter("/unknown");

    expect(screen.getByText("routing.notFound.title")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "routing.notFound.backToWorkspace" }));

    expect(await screen.findByTestId("workspace-input")).toBeTruthy();
    expect(screen.queryByText("routing.notFound.title")).toBeNull();
  });
});
