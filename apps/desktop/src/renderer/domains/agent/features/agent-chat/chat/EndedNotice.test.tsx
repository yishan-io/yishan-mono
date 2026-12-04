// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EndedNotice } from "./EndedNotice";

const flows = vi.hoisted(() => ({ closeAgentSession: vi.fn(), continueAgentSession: vi.fn() }));
vi.mock("../../../runtime/agentSessions", () => flows);
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("EndedNotice", () => {
  it("lets the user continue the ended chat or close it", () => {
    render(<EndedNotice sessionId="chat-1" />);

    expect(screen.getByText("agentChat.ended.message")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "agentChat.ended.continue" }));
    expect(flows.continueAgentSession).toHaveBeenCalledWith("chat-1");
    fireEvent.click(screen.getByRole("button", { name: "agentChat.ended.close" }));
    expect(flows.closeAgentSession).toHaveBeenCalledWith("chat-1");
  });
});
