// @vitest-environment jsdom

import { resources } from "@renderer/i18n";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createInstance } from "i18next";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { AgentContentBlock } from "../../../chat/types";
import { ToolCardFixture as AgentToolCallCard } from "./__tests__/toolCardFixtures";

afterEach(cleanup);

const english = createInstance();
beforeAll(async () => {
  await english.init({ resources, lng: "en", ns: ["agentChat"], defaultNS: "agentChat" });
});

function call(name: string, args: Record<string, unknown>) {
  return { type: "toolCall", id: `tool-${name}`, name, arguments: args } as Extract<
    AgentContentBlock,
    { type: "toolCall" }
  >;
}

describe("AgentToolCallCard — browser tools", () => {
  it("shows an open as its address and the errors the load logged", () => {
    render(
      <I18nextProvider i18n={english}>
        <AgentToolCallCard
          toolCall={call("browser_open", { url: "localhost:3000" })}
          result={{
            id: "r",
            role: "toolResult",
            toolName: "browser_open",
            content: "Opened http://localhost:3000/ in tab t1.\nSo far: 2 console errors, 0 failed requests.",
            details: { url: "http://localhost:3000/", consoleErrors: 2, failedRequests: 0 },
          }}
        />
      </I18nextProvider>,
    );

    const card = screen.getByTestId("browser-tool-card");
    expect(card.textContent).toContain("Open");
    expect(card.textContent).toContain("localhost:3000");
    expect(card.textContent).toContain("2 console errors");
    expect(card.textContent).not.toContain("failed request");

    fireEvent.click(card);
    expect(screen.getByText(/So far: 2 console errors/)).toBeTruthy();
  });

  it("shows a click by the element's ref", () => {
    render(<AgentToolCallCard toolCall={call("browser_click", { ref: 12 })} />);
    expect(screen.getByTestId("browser-tool-card").textContent).toContain("ref=12");
  });
});
