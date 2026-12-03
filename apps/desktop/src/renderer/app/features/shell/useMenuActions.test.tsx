// @vitest-environment jsdom

import { fileTreeStore } from "@renderer/domains/files";
import { ACTIONS, type AppActionPayload } from "@renderer/transport/host/events";
import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { popupStore } from "../../state/popupStore";
import { useMenuActions } from "./useMenuActions";

const host = vi.hoisted(() => ({ send: undefined as undefined | ((payload: unknown) => void) }));

vi.mock("@renderer/transport/host/events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/transport/host/events")>()),
  subscribeHostEvent: (_name: string, listener: (payload: unknown) => void) => {
    host.send = listener;
    return () => undefined;
  },
}));

const onToggleLeftPane = vi.fn();
const requestDeleteSelection = vi.fn();
const initialFileTree = fileTreeStore.getState();
const initialPopups = popupStore.getState();

function Probe() {
  useMenuActions({ leftCollapsed: false, rightCollapsed: false, onToggleLeftPane });
  return <div data-testid="path">{useLocation().pathname}</div>;
}

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Probe />
    </MemoryRouter>,
  );
const send = (payload: AppActionPayload) => act(() => host.send?.(payload));

beforeEach(() => fileTreeStore.setState({ requestDeleteSelection }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  fileTreeStore.setState(initialFileTree, true);
  popupStore.setState(initialPopups, true);
});

describe("useMenuActions", () => {
  it("runs an action on the workspace page", () => {
    renderAt("/");
    send({ action: ACTIONS.TOGGLE_LEFT_PANE });
    expect(onToggleLeftPane).toHaveBeenCalledOnce();
  });

  it("only navigates while a popup is open or another page is shown", () => {
    renderAt("/settings");
    send({ action: ACTIONS.TOGGLE_LEFT_PANE });
    send({ action: ACTIONS.NAVIGATE, path: "/" });
    expect(screen.getByTestId("path").textContent).toBe("/");

    act(() => popupStore.getState().registerPopup());
    send({ action: ACTIONS.TOGGLE_LEFT_PANE });
    expect(onToggleLeftPane).not.toHaveBeenCalled();
  });

  it("leaves file actions to a focused text field", () => {
    renderAt("/");
    const input = document.body.appendChild(document.createElement("input"));
    input.focus();
    send({ action: ACTIONS.FILE_DELETE });
    expect(requestDeleteSelection).not.toHaveBeenCalled();

    input.remove();
    send({ action: ACTIONS.FILE_DELETE });
    expect(requestDeleteSelection).toHaveBeenCalledOnce();
  });
});
