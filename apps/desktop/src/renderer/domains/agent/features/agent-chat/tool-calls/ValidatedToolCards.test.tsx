// @vitest-environment jsdom
import { resources } from "@renderer/i18n";
import { renderWithAppTheme } from "@renderer/testUtils/renderWithAppTheme";
import { createAppTheme } from "@renderer/ui/theme";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { createInstance } from "i18next";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, it } from "vitest";
import { projectToolCard } from "../../../chat/transcript/presentation";
import type { ToolCallSource } from "../../../chat/transcript/toolCalls.types";
import { AgentToolCallCard } from "./AgentToolCallCard";
import type { AgentToolCallCardProps } from "./summary";

const source: ToolCallSource = { id: "fact", origin: "live", isFinal: true, priority: 1 };
const cards = [
  { name: "read", args: { path: "src/read.ts" }, label: "src/read.ts" },
  { name: "bash", args: { command: "echo validated" }, label: "echo validated" },
  { name: "edit", args: { path: "src/edit.ts" }, label: "src/edit.ts" },
  { name: "write", args: { path: "src/write.ts" }, label: "src/write.ts" },
  { name: "grep", args: { pattern: "validated-pattern" }, label: "validated-pattern" },
  { name: "memory_read", args: { path: "notes/validated.md" }, label: "notes/validated.md" },
  { name: "memory_search", args: { query: "validated-query" }, label: "validated-query" },
  {
    name: "web_fetch",
    args: { url: "https://validated.example" },
    label: "https://validated.example",
  },
];

function model(name: string, args: Record<string, unknown>): AgentToolCallCardProps {
  return projectToolCard({
    sessionId: "session",
    callId: "call",
    executionState: "unknown",
    owner: { name, arguments: args, source },
  });
}
afterEach(cleanup);

describe("validated payload slice A", () => {
  it.each(cards)("uses validated $name fields with missing and wrong descriptor arguments", ({ name, args, label }) => {
    const projected = model(name, args);
    for (const argumentsOverride of [{}, { path: 42, command: false, pattern: [], query: null, url: 42 }]) {
      const input = { ...projected, toolCall: { ...projected.toolCall, arguments: argumentsOverride } };
      const before = structuredClone(input);
      const view = renderWithAppTheme(<AgentToolCallCard {...input} />);
      expect(screen.getByText(label)).toBeTruthy();
      expect(input).toEqual(before);
      view.unmount();
    }
  });

  it.each(cards)(
    "keeps wrong-kind $name arguments/output visible and supports kind changes",
    ({ name, args, label }) => {
      const projected = model(name, args);
      const input: AgentToolCallCardProps = {
        ...projected,
        renderer: { kind: "generic" },
        result: { text: "fallback output", isError: false },
      };
      const view = renderWithAppTheme(<AgentToolCallCard {...input} />);
      expect(screen.getByText("agentChat.toolCard.labels.arguments")).toBeTruthy();
      expect(
        screen.getByText(
          (_, element) => element?.tagName === "PRE" && element.textContent === JSON.stringify(args, null, 2),
        ),
      ).toBeTruthy();
      fireEvent.click(screen.getByText(name));
      expect(screen.getByText("fallback output")).toBeTruthy();
      view.rerender(<AgentToolCallCard {...projected} />);
      expect(screen.getByText(label)).toBeTruthy();
      view.rerender(<AgentToolCallCard {...input} />);
      expect(screen.getByText("agentChat.toolCard.labels.arguments")).toBeTruthy();
    },
  );

  it("counts validated batch URLs rather than unvalidated page entries", async () => {
    const english = createInstance();
    await english.init({ resources, lng: "en", ns: ["agentChat"], defaultNS: "agentChat" });
    const projected = model("web_fetch", { pages: [{ url: "https://one.example" }, { url: "https://two.example" }] });
    renderWithAppTheme(
      <I18nextProvider i18n={english}>
        <AgentToolCallCard {...projected} toolCall={{ ...projected.toolCall, arguments: { pages: [{}] } }} />
      </I18nextProvider>,
    );
    expect(screen.getByText("2 pages")).toBeTruthy();
  });
});

describe("runtime error slice B", () => {
  it.each(cards)("uses model error for $name even before result arrives", ({ name, args }) => {
    const projected = model(name, args);
    const theme = createAppTheme("dark");
    const expectedStyle = document.createElement("div").style;
    expectedStyle.borderColor = theme.palette.error.main;
    const view = renderWithAppTheme(<AgentToolCallCard {...projected} isError result={null} />, { theme });
    const shell = view.container.firstElementChild;
    expect(shell).not.toBeNull();
    expect(shell && getComputedStyle(shell).borderColor).toBe(expectedStyle.borderColor);
    view.rerender(<AgentToolCallCard {...projected} isError result={{ text: "runtime failure", isError: false }} />);
    fireEvent.click(screen.getByTestId("tool-chevron-right"));
    expect(screen.getByText(/agentChat.toolCard.error/)).toBeTruthy();
    expect(screen.getByText("runtime failure")).toBeTruthy();
  });

  it("does not synthesize a successful write diff for a runtime failure with no result", () => {
    const projected = model("write", { path: "src/new.ts", content: "export const added = true;\n" });
    const view = renderWithAppTheme(<AgentToolCallCard {...projected} isError result={null} />);
    expect(view.container.querySelector("diffs-container")).toBeNull();
    view.rerender(<AgentToolCallCard {...projected} isError={false} />);
    expect(view.container.querySelector("diffs-container")).not.toBeNull();
  });

  it("retains read ranges and skill markers", () => {
    renderWithAppTheme(
      <AgentToolCallCard {...model("read", { path: "/skills/check/SKILL.md", offset: 2, limit: 3 })} />,
    );
    expect(screen.getByText("check")).toBeTruthy();
    expect(screen.getByText("2-4")).toBeTruthy();
  });

  it("retains grep match links", () => {
    renderWithAppTheme(
      <AgentToolCallCard
        {...model("grep", { pattern: "needle", path: "src" })}
        workspacePath="/workspace"
        result={{ text: "src/main.ts:7: needle here", isError: false }}
      />,
    );
    fireEvent.click(screen.getByTestId("tool-chevron-right"));
    expect(screen.getByRole("button", { name: "main.ts:7: needle here" })).toBeTruthy();
  });

  it("retains fetched markdown and links", async () => {
    renderWithAppTheme(
      <AgentToolCallCard
        {...model("web_fetch", { url: "https://validated.example" })}
        result={{ text: "## Fetched heading\n\n[Source](https://source.example)", isError: false }}
      />,
    );
    fireEvent.click(screen.getByTestId("tool-chevron-right"));
    expect(await screen.findByRole("heading", { name: "Fetched heading" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Source" }).getAttribute("href")).toBe("https://source.example");
  });

  it("retains supplied patch rendering", () => {
    const patch = "--- a/src/edit.ts\n+++ b/src/edit.ts\n@@ -1 +1 @@\n-old\n+new\n";
    const view = renderWithAppTheme(
      <AgentToolCallCard
        {...model("edit", { path: "src/edit.ts" })}
        result={{ text: "edited", details: { patch }, isError: false }}
      />,
    );
    expect(view.container.querySelector("diffs-container")).not.toBeNull();
    fireEvent.click(screen.getByTestId("tool-chevron-right"));
    expect(screen.getByText("edited")).toBeTruthy();
  });
});
