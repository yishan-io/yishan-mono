// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runtime = vi.hoisted(() => ({ open: vi.fn(), close: vi.fn() }));
vi.mock("../../../runtime/agentSessions", () => ({
  openScheduledRunSession: runtime.open,
  closeAgentSession: runtime.close,
}));
vi.mock("./AgentChatView", () => ({ AgentChatView: () => null }));

import { ScheduledRunChat } from "./ScheduledRunChat";

const props = { sessionId: "run-1", workspaceId: "ws", cwd: "/repo", title: "Nightly" };

beforeEach(() => {
  vi.useFakeTimers();
  runtime.open.mockClear();
  runtime.close.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ScheduledRunChat", () => {
  it("keeps the session open through React's second effect run", () => {
    render(
      <StrictMode>
        <ScheduledRunChat {...props} />
      </StrictMode>,
    );
    act(() => vi.runAllTimers());
    expect(runtime.open).toHaveBeenCalled();
    expect(runtime.close).not.toHaveBeenCalled();
  });

  it("closes the session once the view is gone", () => {
    const view = render(<ScheduledRunChat {...props} />);
    view.unmount();
    expect(runtime.close).not.toHaveBeenCalled();
    act(() => vi.runAllTimers());
    expect(runtime.close).toHaveBeenCalledWith("run-1");
  });
});
