// biome-ignore-all lint/performance/useDomNodeTextContent: the composer reads innerText, so the tests stub it
// @vitest-environment jsdom

import { createTestQueryClient } from "@renderer/testing/renderWithQueryClient";
import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, createEvent, fireEvent, render as renderPlain, screen } from "@testing-library/react";
import { type ReactElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RichComposer } from "./RichComposer";

vi.mock("@renderer/transport/daemon", () => mockDaemonCalls(() => ({})));

function render(ui: ReactElement) {
  const client = createTestQueryClient();
  return renderPlain(ui, {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
}

function Controlled({ initial = "", onSubmit }: { initial?: string; onSubmit?: (value: string) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <RichComposer
      placeholder="Type a message…"
      value={value}
      onChange={setValue}
      onSubmit={onSubmit}
      suggestion="run the tests"
      suggestionHint="Tab to use the suggestion"
    />
  );
}

const textbox = () => screen.getByRole("textbox", { name: "Type a message…" });

function pressTab(key = "Tab"): boolean {
  const event = createEvent.keyDown(textbox(), { key });
  fireEvent(textbox(), event);
  return event.defaultPrevented;
}

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "innerText", {
    configurable: true,
    get() {
      return this.textContent ?? "";
    },
    set(value: string) {
      this.textContent = value;
    },
  });
});

afterEach(cleanup);

describe("RichComposer prompt suggestion", () => {
  it("shows the suggestion in the empty composer and keeps its label", () => {
    render(<Controlled />);
    expect(textbox().getAttribute("data-placeholder")).toBe("run the tests");

    fireEvent.focus(textbox());
    expect(screen.getByText("Tab to use the suggestion")).toBeTruthy();
  });

  it("puts the suggestion in with Tab, to edit or send, and sends nothing", () => {
    const onSubmit = vi.fn();
    render(<Controlled onSubmit={onSubmit} />);

    expect(pressTab()).toBe(true);
    expect(textbox().textContent).toBe("run the tests");
    expect(onSubmit).not.toHaveBeenCalled();
    // Once it is the draft, the hint goes and Tab is native again.
    fireEvent.focus(textbox());
    expect(screen.queryByText("Tab to use the suggestion")).toBeNull();
    expect(pressTab()).toBe(false);
  });

  it("puts the suggestion in with the right arrow too", () => {
    render(<Controlled />);
    expect(pressTab("ArrowRight")).toBe(true);
    expect(textbox().textContent).toBe("run the tests");
    // In a draft, the arrow moves the caret as always.
    expect(pressTab("ArrowRight")).toBe(false);
  });

  it("hides the suggestion once there is text, and leaves Tab native", () => {
    render(<Controlled initial="fix the" />);
    expect(textbox().getAttribute("data-placeholder")).toBe("Type a message…");
    expect(pressTab()).toBe(false);
    expect(textbox().textContent).toBe("fix the");
  });

  it("leaves Tab native without a suggestion", () => {
    render(<RichComposer placeholder="Type a message…" />);
    expect(textbox().getAttribute("data-placeholder")).toBe("Type a message…");
    expect(pressTab()).toBe(false);
  });

  it("shows no suggestion while disabled", () => {
    render(<RichComposer placeholder="Type a message…" disabled suggestion="run the tests" />);
    expect(textbox().getAttribute("data-placeholder")).toBe("Type a message…");
  });
});
