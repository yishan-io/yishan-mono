// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentChatStore } from "../../../state/agentChatStore";
import { PermissionModeControl } from "./PermissionModeControl";

const mocks = vi.hoisted(() => ({ setPermissionMode: vi.fn(async () => undefined) }));

vi.mock("../../../runtime/agentChatBackend", () => ({
  getAgentChatBackend: () => ({ setPermissionMode: mocks.setPermissionMode }),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, string>) => (options?.mode ? `${key}:${options.mode}` : key),
  }),
}));

const initialChats = agentChatStore.getState();

beforeEach(() => {
  agentChatStore.getState().initSession("tab", "tab");
});

afterEach(() => {
  cleanup();
  agentChatStore.setState(initialChats, true);
  vi.clearAllMocks();
});

describe("PermissionModeControl", () => {
  it("renders nothing for a chat without a permission mode", () => {
    const { container } = render(<PermissionModeControl tabId="tab" />);
    expect(container.innerHTML).toBe("");
  });

  it("shows the mode and switches to the one picked", () => {
    agentChatStore.getState().setPermissionMode("tab", "default");
    render(<PermissionModeControl tabId="tab" />);
    fireEvent.click(
      screen.getByRole("button", {
        name: "agentChat.permissionMode.current:agentChat.permissionMode.modes.default",
      }),
    );
    expect(screen.getByRole("menuitemradio", { name: /modes\.default/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("menuitemradio", { name: /modes\.plan/ }));
    expect(mocks.setPermissionMode).toHaveBeenCalledWith("tab", "plan");
  });

  it("shows a mode set outside Yishan by its own name", () => {
    agentChatStore.getState().setPermissionMode("tab", "bypassPermissions");
    render(<PermissionModeControl tabId="tab" />);
    expect(screen.getByText("bypassPermissions")).toBeTruthy();
  });
});
