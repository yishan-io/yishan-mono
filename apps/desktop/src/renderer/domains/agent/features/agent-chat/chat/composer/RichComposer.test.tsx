import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { FILETREE_DRAG_MIME } from "@renderer/domains/files";
import { createTestQueryClient } from "@renderer/testing/renderWithQueryClient";
import type { FileSearchResult } from "@shared/contracts/generated/daemon";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, createEvent, fireEvent, render as renderPlain, screen, waitFor } from "@testing-library/react";
import { type ReactElement, createRef, useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RichComposer, type RichComposerHandle } from "./RichComposer";
import { getComposerCaretOffset, setComposerCaretOffset } from "./composerDom";
import { type SlashCommand, renderComposerHtml } from "./composerText";

const mocks = vi.hoisted(() => ({ searchFiles: vi.fn() }));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({ "file.search": ({ query }: { query: string }) => mocks.searchFiles(query) })),
);

function render(ui: ReactElement) {
  const client = createTestQueryClient();
  return renderPlain(ui, {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
}

const SLASH_COMMANDS: SlashCommand[] = [
  {
    id: "skill:brainstorm",
    category: "skill",
    title: "/brainstorm",
    description: "Explore ideas before implementation.",
  },
  {
    id: "agent:claude",
    category: "agent",
    title: "/claude",
    description: "Agent · Claude",
  },
];

let scrollIntoViewMock: ReturnType<typeof vi.fn>;

beforeAll(async () => {
  const { initI18n, i18n } = await import("@renderer/i18n");
  await initI18n();
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  scrollIntoViewMock = vi.fn();
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: scrollIntoViewMock,
  });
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

afterEach(() => {
  cleanup();
  mocks.searchFiles.mockReset();
});

describe("RichComposer", () => {
  it("focuses through its imperative handle", () => {
    const ref = createRef<RichComposerHandle>();
    render(<RichComposer ref={ref} placeholder="Type a message…" />);

    ref.current?.focus();

    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Type a message…" }));
  });

  it("shows the focus shortcut hint only while the composer is unfocused", () => {
    render(<RichComposer placeholder="Type a message…" focusShortcutHint="⌘ + L to focus" />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    expect(screen.getByText(/L to focus/)).toBeTruthy();

    fireEvent.focus(textbox);
    expect(screen.queryByText(/L to focus/)).toBeNull();

    fireEvent.blur(textbox);
    expect(screen.getByText(/L to focus/)).toBeTruthy();
  });

  it("does not accept input while disabled", () => {
    const onChange = vi.fn();
    render(<RichComposer placeholder="Type a message…" disabled onChange={onChange} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    textbox.innerText = "draft";
    fireEvent.input(textbox);

    expect(textbox.getAttribute("contenteditable")).toBe("false");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("does not rewrite equivalent quoted text HTML after input", () => {
    const onChange = vi.fn();
    render(<RichComposer placeholder="Type a message…" onChange={onChange} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    textbox.innerHTML = `He said "it's ready"`;
    const originalTextNode = textbox.firstChild;

    fireEvent.input(textbox);

    expect(onChange).toHaveBeenCalledWith(`He said "it's ready"`);
    expect(textbox.firstChild).toBe(originalTextNode);
  });

  it("does not rewrite plain-text DOM after input", () => {
    render(<RichComposer placeholder="Type a message…" />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    textbox.innerHTML = "<span>你好 </span>";
    const nativeCompositionNode = textbox.firstChild;

    fireEvent.input(textbox, { isComposing: false, inputType: "insertText" });

    expect(textbox.firstChild).toBe(nativeCompositionNode);
  });

  it("defers controlled markup synchronization until the final input after compositionend", () => {
    const onChange = vi.fn();

    function ControlledComposer() {
      const [value, setValue] = useState("");
      return (
        <RichComposer
          placeholder="Type a message…"
          value={value}
          onChange={(nextValue) => {
            onChange(nextValue);
            setValue(nextValue);
          }}
          slashCommands={SLASH_COMMANDS}
        />
      );
    }

    render(<ControlledComposer />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    fireEvent.compositionStart(textbox);
    textbox.innerText = "/brain";
    const compositionTextNode = textbox.firstChild;
    setComposerCaretOffset(textbox, 2);
    fireEvent.input(textbox, { isComposing: true });

    expect(onChange).not.toHaveBeenCalled();
    expect(textbox.firstChild).toBe(compositionTextNode);
    fireEvent.compositionEnd(textbox);
    expect(textbox.firstChild).toBe(compositionTextNode);
    expect(screen.queryByRole("button", { name: "/brainstorm" })).toBeNull();

    fireEvent.input(textbox, { isComposing: false });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("/brain");
    expect(textbox.firstChild).not.toBe(compositionTextNode);
    expect(textbox.querySelector(".composer-slash")?.textContent).toBe("/brain");
    expect(screen.getByRole("button", { name: "/brainstorm" })).toBeTruthy();
  });

  it("keeps a plain-text IME commit that finalizes at compositionend", () => {
    const onChange = vi.fn();

    function ControlledComposer() {
      const [value, setValue] = useState("");
      return (
        <RichComposer
          placeholder="Type a message…"
          value={value}
          onChange={(nextValue) => {
            onChange(nextValue);
            setValue(nextValue);
          }}
        />
      );
    }

    render(<ControlledComposer />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    fireEvent.compositionStart(textbox);
    textbox.innerText = "你";
    fireEvent.input(textbox, { isComposing: true, inputType: "insertCompositionText" });

    textbox.innerText = "你好";
    fireEvent.compositionEnd(textbox);

    expect(textbox.textContent).toBe("你好");
    expect(onChange).toHaveBeenLastCalledWith("你好");
  });

  it("suppresses Chromium's trailing input after a canceled composition", () => {
    const onChange = vi.fn();
    render(<RichComposer placeholder="Type a message…" value="draft" onChange={onChange} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    fireEvent.compositionStart(textbox);
    fireEvent.compositionEnd(textbox);
    fireEvent.input(textbox, { isComposing: false, inputType: "insertText" });

    expect(onChange).not.toHaveBeenCalled();
  });

  it("does not emit a change for an uncontrolled canceled composition", () => {
    const onChange = vi.fn();
    render(<RichComposer placeholder="Type a message…" onChange={onChange} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    textbox.innerText = "draft";
    fireEvent.input(textbox, { isComposing: false, inputType: "insertText" });
    onChange.mockClear();

    fireEvent.compositionStart(textbox);
    fireEvent.compositionEnd(textbox);
    fireEvent.input(textbox, { isComposing: false, inputType: "insertText" });

    expect(onChange).not.toHaveBeenCalled();
  });

  it("does not propagate intermediate composition text to the controlled draft", () => {
    const onChange = vi.fn();
    render(<RichComposer placeholder="Type a message…" onChange={onChange} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    fireEvent.compositionStart(textbox);
    textbox.innerText = "ni";
    fireEvent.input(textbox, { isComposing: true, inputType: "insertCompositionText" });
    textbox.innerText = "你";
    fireEvent.input(textbox, { isComposing: true, inputType: "insertCompositionText" });

    expect(onChange).not.toHaveBeenCalled();

    fireEvent.compositionEnd(textbox);

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("你");
  });

  it("does not emit a compositionend change after becoming disabled during composition", () => {
    const onChange = vi.fn();

    function ComposerThatCanBeDisabled() {
      const [isDisabled, setIsDisabled] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setIsDisabled(true)}>
            Disable composer
          </button>
          <RichComposer placeholder="Type a message…" disabled={isDisabled} onChange={onChange} />
        </>
      );
    }

    render(<ComposerThatCanBeDisabled />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    fireEvent.compositionStart(textbox);
    textbox.innerText = "你好";
    fireEvent.input(textbox, { isComposing: true, inputType: "insertCompositionText" });
    fireEvent.click(screen.getByRole("button", { name: "Disable composer" }));
    textbox.innerText = "你好啊";
    fireEvent.compositionEnd(textbox);

    expect(onChange).not.toHaveBeenCalled();
  });

  it("inserts a literal space when macOS Pinyin consumes it after compositionend", () => {
    const onChange = vi.fn();
    function ControlledComposer() {
      const [value, setValue] = useState("");
      return (
        <RichComposer
          placeholder="Type a message…"
          value={value}
          onChange={(nextValue) => {
            onChange(nextValue);
            setValue(nextValue);
          }}
        />
      );
    }
    render(<ControlledComposer />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    fireEvent.compositionStart(textbox);
    textbox.innerText = "你好";
    fireEvent.input(textbox, { isComposing: true, inputType: "insertCompositionText" });
    fireEvent.compositionEnd(textbox);
    const spaceKeyDown = createEvent.keyDown(textbox, { key: " " });
    fireEvent(textbox, spaceKeyDown);

    expect(spaceKeyDown.defaultPrevented).toBe(true);
    expect(textbox.textContent).toBe("你好 ");
    expect(onChange).toHaveBeenLastCalledWith("你好 ");
  });

  it("does not treat input after compositionend as final when the IME finalized before it", () => {
    render(<RichComposer placeholder="Type a message…" slashCommands={SLASH_COMMANDS} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    fireEvent.compositionStart(textbox);
    textbox.innerText = "/brain";
    fireEvent.input(textbox, { isComposing: true });
    fireEvent.input(textbox, { isComposing: false });
    fireEvent.compositionEnd(textbox);

    textbox.innerText = "/brainx";
    fireEvent.input(textbox, { isComposing: false });

    expect(textbox.querySelector(".composer-slash")?.textContent).toBe("/brainx");
  });

  it("recognizes an IME commit input before compositionend even when it is marked composing", () => {
    render(<RichComposer placeholder="Type a message…" slashCommands={SLASH_COMMANDS} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    fireEvent.compositionStart(textbox);
    textbox.innerText = "/brain";
    fireEvent.input(textbox, { isComposing: true, inputType: "insertCompositionText" });
    fireEvent.input(textbox, { isComposing: true, inputType: "insertText" });
    fireEvent.compositionEnd(textbox);

    textbox.innerText = "/brainx";
    fireEvent.input(textbox, { isComposing: false, inputType: "insertText" });

    expect(textbox.querySelector(".composer-slash")?.textContent).toBe("/brainx");
  });

  it("preserves the first native space after Chinese composition", () => {
    const onChange = vi.fn();
    render(<RichComposer placeholder="Type a message…" onChange={onChange} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    fireEvent.compositionStart(textbox);
    textbox.innerHTML = "<span>你好</span>";
    const compositionTextNode = textbox.firstChild;
    fireEvent.input(textbox, { isComposing: true });
    fireEvent.compositionEnd(textbox);

    fireEvent.input(textbox, { isComposing: false });
    expect(textbox.firstChild).toBe(compositionTextNode);

    textbox.innerText = "你好 ";
    fireEvent.input(textbox, { isComposing: false });

    expect(textbox.textContent).toBe("你好 ");
    expect(onChange).toHaveBeenLastCalledWith("你好 ");
  });

  it("closes suggestion menus and leaves navigation keys native during composition", async () => {
    mocks.searchFiles.mockImplementation(async () => [{ path: "src/main.ts", highlightedPathIndexes: [] }]);
    render(
      <RichComposer
        placeholder="Type a message…"
        slashCommands={SLASH_COMMANDS}
        mentionWorkspaceId="workspace-1"
        onMentionFile={vi.fn()}
      />,
    );

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    textbox.innerText = "/";
    fireEvent.input(textbox);
    expect(screen.getByRole("button", { name: "/brainstorm" })).toBeTruthy();

    fireEvent.compositionStart(textbox);
    expect(screen.queryByRole("button", { name: "/brainstorm" })).toBeNull();
    for (const key of ["ArrowDown", "Enter", "Tab"]) {
      const keydown = createEvent.keyDown(textbox, { key });
      fireEvent(textbox, keydown);
      expect(keydown.defaultPrevented).toBe(false);
    }

    textbox.innerText = "@main";
    setComposerCaretOffset(textbox, 5);
    fireEvent.compositionEnd(textbox);
    fireEvent.input(textbox, { isComposing: false });
    expect(await screen.findByRole("button", { name: "src/main.ts" })).toBeTruthy();
    fireEvent.compositionStart(textbox);
    expect(screen.queryByRole("button", { name: "src/main.ts" })).toBeNull();
  });

  it("applies a controlled value received during composition after the final input", () => {
    function ControlledComposer() {
      const [value, setValue] = useState("initial");
      return (
        <>
          <button type="button" onClick={() => setValue("external value")}>
            Update value
          </button>
          <RichComposer placeholder="Type a message…" value={value} onChange={setValue} />
        </>
      );
    }

    render(<ControlledComposer />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    fireEvent.compositionStart(textbox);
    textbox.innerText = "composing";
    fireEvent.input(textbox, { isComposing: true });
    fireEvent.click(screen.getByRole("button", { name: "Update value" }));
    expect(textbox.textContent).toBe("composing");

    fireEvent.compositionEnd(textbox);
    expect(textbox.textContent).toBe("composing");
    fireEvent.input(textbox, { isComposing: false });

    expect(textbox.textContent).toBe("external value");
  });

  it("applies an external controlled value when macOS Pinyin emits no final input", async () => {
    function ControlledComposer() {
      const [value, setValue] = useState("initial");
      return (
        <>
          <button type="button" onClick={() => setValue("external value")}>
            Update value
          </button>
          <RichComposer placeholder="Type a message…" value={value} onChange={setValue} />
        </>
      );
    }

    render(<ControlledComposer />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    fireEvent.compositionStart(textbox);
    textbox.innerText = "你好";
    fireEvent.input(textbox, { isComposing: true, inputType: "insertCompositionText" });
    fireEvent.click(screen.getByRole("button", { name: "Update value" }));
    fireEvent.compositionEnd(textbox);

    await waitFor(() => expect(textbox.textContent).toBe("external value"));
  });

  it("cancels a pending composition timeout when another composition begins", () => {
    vi.useFakeTimers();
    try {
      const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout");
      render(<RichComposer placeholder="Type a message…" />);

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      fireEvent.compositionStart(textbox);
      textbox.innerText = "你";
      fireEvent.compositionEnd(textbox);
      fireEvent.compositionStart(textbox);

      expect(clearTimeoutSpy).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("cleans up a pending composition timeout on unmount", () => {
    vi.useFakeTimers();
    try {
      const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout");
      const renderedComposer = render(<RichComposer placeholder="Type a message…" />);
      const textbox = screen.getByRole("textbox", { name: "Type a message…" });

      fireEvent.compositionStart(textbox);
      textbox.innerText = "你";
      fireEvent.compositionEnd(textbox);
      renderedComposer.unmount();

      expect(clearTimeoutSpy).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("clears a controlled draft after a successful Enter submit", async () => {
    const onSubmit = vi.fn(async () => undefined);

    function ControlledComposer() {
      const [value, setValue] = useState("");
      return <RichComposer placeholder="Type a message…" value={value} onChange={setValue} onSubmit={onSubmit} />;
    }

    render(<ControlledComposer />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    textbox.innerText = "hello";
    fireEvent.input(textbox);
    fireEvent.keyDown(textbox, { key: "Enter" });

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("hello"));
    await waitFor(() => expect(textbox.textContent).toBe(""));
  });

  it("clears a controlled draft submitted before a composition final-input event", async () => {
    const onSubmit = vi.fn(async () => undefined);

    function ControlledComposer() {
      const [value, setValue] = useState("");
      return <RichComposer placeholder="Type a message…" value={value} onChange={setValue} onSubmit={onSubmit} />;
    }

    render(<ControlledComposer />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    fireEvent.compositionStart(textbox);
    textbox.innerText = "你好";
    fireEvent.input(textbox, { isComposing: true });
    fireEvent.compositionEnd(textbox);
    fireEvent.keyDown(textbox, { key: "Enter" });

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("你好"));
    await waitFor(() => expect(textbox.textContent).toBe(""));
  });

  it("keeps the draft when the submit reports failure (resolved false)", async () => {
    const onSubmit = vi.fn(async () => false);
    render(<RichComposer placeholder="Type a message…" onSubmit={onSubmit} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    textbox.innerText = "hello";
    fireEvent.keyDown(textbox, { key: "Enter" });

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("hello"));
    expect(textbox.textContent).toBe("hello");
  });

  it("keeps the draft when the submit rejects", async () => {
    const onSubmit = vi.fn(async () => {
      throw new Error("pi session not found");
    });
    render(<RichComposer placeholder="Type a message…" onSubmit={onSubmit} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    textbox.innerText = "hello";
    fireEvent.keyDown(textbox, { key: "Enter" });

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("hello"));
    expect(textbox.textContent).toBe("hello");
  });

  it("ignores Enter while a submit is in flight (no double send)", async () => {
    let resolveSubmit: ((value: unknown) => void) | undefined;
    const onSubmit = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveSubmit = resolve;
        }),
    );
    render(<RichComposer placeholder="Type a message…" onSubmit={onSubmit} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    textbox.innerText = "hello";
    fireEvent.keyDown(textbox, { key: "Enter" });
    fireEvent.keyDown(textbox, { key: "Enter" });

    expect(onSubmit).toHaveBeenCalledTimes(1);
    resolveSubmit?.(undefined);
    await waitFor(() => expect(textbox.textContent).toBe(""));
  });

  it("moves the cursor to the end after dropping a file path", () => {
    const droppedPath = "/tmp/report.md";

    function ControlledComposer() {
      const [value, setValue] = useState<string | undefined>();
      return <RichComposer placeholder="Type a message…" value={value} onChange={setValue} />;
    }

    render(<ControlledComposer />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    const composerText = `Before ${droppedPath}`;
    textbox.innerHTML = renderComposerHtml(composerText);
    Object.defineProperty(textbox, "innerText", { configurable: true, value: composerText, writable: true });
    textbox.focus();
    setComposerCaretOffset(textbox, 0);
    fireEvent.input(textbox, { inputType: "insertFromDrop" });

    expect(document.activeElement).toBe(textbox);
    expect(getComposerCaretOffset(textbox)).toBe(composerText.length);
  });

  it("shows slash commands after typing slash", () => {
    render(<RichComposer placeholder="Type a message…" slashCommands={SLASH_COMMANDS} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    textbox.innerText = "/";
    fireEvent.input(textbox);

    expect(screen.getByRole("button", { name: "/brainstorm" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "/claude" })).toBeTruthy();
  });

  it("does not match slash commands by description text", () => {
    render(<RichComposer placeholder="Type a message…" slashCommands={SLASH_COMMANDS} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    textbox.innerText = "/ideas";
    fireEvent.input(textbox);

    expect(screen.getByText("No matching commands")).toBeTruthy();
  });

  it("selects the first slash command by default when pressing Enter", () => {
    const onChange = vi.fn();

    render(<RichComposer placeholder="Type a message…" slashCommands={SLASH_COMMANDS} onChange={onChange} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    textbox.innerText = "/";
    fireEvent.input(textbox);
    fireEvent.keyDown(textbox, { key: "Enter" });

    expect(textbox.textContent).toBe("/brainstorm ");
    expect(onChange).toHaveBeenLastCalledWith("/brainstorm ");
  });

  it("supports up/down keys to change the selected slash command with looping", () => {
    const onChange = vi.fn();

    render(<RichComposer placeholder="Type a message…" slashCommands={SLASH_COMMANDS} onChange={onChange} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    textbox.innerText = "/";
    fireEvent.input(textbox);
    fireEvent.keyDown(textbox, { key: "ArrowUp" });
    fireEvent.keyDown(textbox, { key: "Enter" });

    expect(textbox.textContent).toBe("/claude ");
    expect(onChange).toHaveBeenLastCalledWith("/claude ");
  });

  it("wraps from the last slash command back to the first on ArrowDown", () => {
    const onChange = vi.fn();

    render(<RichComposer placeholder="Type a message…" slashCommands={SLASH_COMMANDS} onChange={onChange} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    textbox.innerText = "/";
    fireEvent.input(textbox);
    fireEvent.keyDown(textbox, { key: "ArrowDown" });
    fireEvent.keyDown(textbox, { key: "ArrowDown" });
    fireEvent.keyDown(textbox, { key: "Enter" });

    expect(textbox.textContent).toBe("/brainstorm ");
    expect(onChange).toHaveBeenLastCalledWith("/brainstorm ");
  });

  it("scrolls the selected slash command into view when using arrow keys", () => {
    render(<RichComposer placeholder="Type a message…" slashCommands={SLASH_COMMANDS} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    textbox.innerText = "/";
    fireEvent.input(textbox);
    scrollIntoViewMock.mockClear();

    fireEvent.keyDown(textbox, { key: "ArrowDown" });

    expect(scrollIntoViewMock).toHaveBeenCalledWith({ block: "nearest" });
  });

  it("supports Tab to insert the currently selected slash command", () => {
    const onChange = vi.fn();

    render(<RichComposer placeholder="Type a message…" slashCommands={SLASH_COMMANDS} onChange={onChange} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    textbox.innerText = "/";
    fireEvent.input(textbox);
    fireEvent.keyDown(textbox, { key: "ArrowDown" });
    fireEvent.keyDown(textbox, { key: "Tab" });

    expect(textbox.textContent).toBe("/claude ");
    expect(onChange).toHaveBeenLastCalledWith("/claude ");
  });

  it("renders inserted skills with the skill slash token class", () => {
    render(<RichComposer placeholder="Type a message…" slashCommands={SLASH_COMMANDS} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    textbox.innerText = "/br";
    fireEvent.input(textbox);
    fireEvent.click(screen.getByRole("button", { name: "/brainstorm" }));

    expect(textbox.querySelector(".composer-slash-skill")?.textContent).toBe("/brainstorm");
  });

  it("renders inserted agents with the agent slash token class", () => {
    render(<RichComposer placeholder="Type a message…" slashCommands={SLASH_COMMANDS} />);

    const textbox = screen.getByRole("textbox", { name: "Type a message…" });
    textbox.innerText = "/cl";
    fireEvent.input(textbox);
    fireEvent.click(screen.getByRole("button", { name: "/claude" }));

    expect(textbox.querySelector(".composer-slash-agent")?.textContent).toBe("/claude");
  });

  it("calls onFilesDrop and suppresses native insertion when a file-tree file is dropped", async () => {
    const onFilesDrop = vi.fn();
    render(<RichComposer placeholder="Type a message…" onFilesDrop={onFilesDrop} />);
    const textbox = screen.getByRole("textbox", { name: "Type a message…" });

    const dt = {
      types: [FILETREE_DRAG_MIME],
      files: [] as unknown as FileList,
      items: [] as unknown as DataTransferItemList,
      getData: (type: string) =>
        type === FILETREE_DRAG_MIME ? JSON.stringify([{ path: "/workspace/src/foo.ts", isDirectory: false }]) : "",
      setData: () => {},
      clearData: () => {},
      dropEffect: "none" as DataTransfer["dropEffect"],
      effectAllowed: "all" as DataTransfer["effectAllowed"],
    } as unknown as DataTransfer;

    // dragenter to activate drag-over state
    const enterEvent = createEvent.dragEnter(textbox);
    Object.defineProperty(enterEvent, "dataTransfer", { value: dt });
    fireEvent(textbox, enterEvent);

    // drop with the filetree payload
    const dropEvent = createEvent.drop(textbox);
    Object.defineProperty(dropEvent, "dataTransfer", { value: dt });
    await act(async () => {
      fireEvent(textbox, dropEvent);
    });

    expect(onFilesDrop).toHaveBeenCalledWith([{ path: "/workspace/src/foo.ts", isDirectory: false }]);
    // native insertion would have set textContent — it must not
    expect(textbox.textContent).toBe("");
  });

  it("attaches standard-path drags (text/uri-list fallback) even without the custom MIME", async () => {
    const onFilesDrop = vi.fn();
    render(<RichComposer placeholder="Type a message…" onFilesDrop={onFilesDrop} />);
    const textbox = screen.getByRole("textbox", { name: "Type a message…" });

    // Mirrors a diff-list drag whose custom MIME was stripped at an OS-level
    // drag boundary: only standard types (text/uri-list + text/plain) survive.
    const dt = {
      types: ["text/uri-list", "text/plain"],
      files: [] as unknown as FileList,
      items: [] as unknown as DataTransferItemList,
      getData: (type: string) => {
        if (type === "text/uri-list") return "file:///workspace/repo/src/app.ts";
        if (type === "text/plain") return "/workspace/repo/src/app.ts";
        return "";
      },
      setData: () => {},
      clearData: () => {},
      dropEffect: "none" as DataTransfer["dropEffect"],
      effectAllowed: "all" as DataTransfer["effectAllowed"],
    } as unknown as DataTransfer;

    const enterEvent = createEvent.dragEnter(textbox);
    Object.defineProperty(enterEvent, "dataTransfer", { value: dt });
    fireEvent(textbox, enterEvent);

    const dropEvent = createEvent.drop(textbox);
    Object.defineProperty(dropEvent, "dataTransfer", { value: dt });
    await act(async () => {
      fireEvent(textbox, dropEvent);
    });

    expect(onFilesDrop).toHaveBeenCalledWith([{ path: "/workspace/repo/src/app.ts", isDirectory: false }]);
  });

  it("calls onPasteBlock for multi-line paste and does not insert text inline", () => {
    const onPasteBlock = vi.fn();
    render(<RichComposer placeholder="Type a message…" onPasteBlock={onPasteBlock} />);
    const textbox = screen.getByRole("textbox", { name: "Type a message…" });

    const multiLineText = "line one\nline two\nline three";
    fireEvent.paste(textbox, {
      clipboardData: { getData: () => multiLineText },
    });

    expect(onPasteBlock).toHaveBeenCalledWith(multiLineText);
    expect(textbox.textContent).toBe("");
  });

  it("inserts single-line paste inline and does not call onPasteBlock", () => {
    const onPasteBlock = vi.fn();
    Object.defineProperty(document, "execCommand", { configurable: true, value: vi.fn() });
    render(<RichComposer placeholder="Type a message…" onPasteBlock={onPasteBlock} />);
    const textbox = screen.getByRole("textbox", { name: "Type a message…" });

    fireEvent.paste(textbox, {
      clipboardData: { getData: () => "just one line" },
    });

    expect(onPasteBlock).not.toHaveBeenCalled();
  });

  describe("file mention menu", () => {
    const MENTION_FILES = [
      { path: "src/renderer/App.tsx", highlightedPathIndexes: [] },
      { path: "src/renderer/main.tsx", highlightedPathIndexes: [] },
      { path: "docs/coding-guide.md", highlightedPathIndexes: [] },
    ];

    function mockFileMentionSearch(query: string) {
      return Promise.resolve(MENTION_FILES.filter((result) => result.path.toLowerCase().includes(query.toLowerCase())));
    }

    it("shows file results after typing @ and searches with the typed query", async () => {
      mocks.searchFiles.mockImplementation(mockFileMentionSearch);
      const onMentionFile = vi.fn();

      render(
        <RichComposer placeholder="Type a message…" mentionWorkspaceId="workspace-1" onMentionFile={onMentionFile} />,
      );

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "@main";
      fireEvent.input(textbox);

      expect(await screen.findByRole("button", { name: "src/renderer/main.tsx" })).toBeTruthy();
      expect(mocks.searchFiles).toHaveBeenCalledWith("main");
    });

    it("does not open the mention menu when no provider is wired", () => {
      render(<RichComposer placeholder="Type a message…" />);

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "@main";
      fireEvent.input(textbox);

      expect(screen.queryByRole("button", { name: "src/renderer/main.tsx" })).toBeNull();
    });

    it("selects a file with ArrowDown and inserts it on Enter, removing the @ token", async () => {
      mocks.searchFiles.mockImplementation(mockFileMentionSearch);
      const onMentionFile = vi.fn();
      const onChange = vi.fn();

      render(
        <RichComposer
          placeholder="Type a message…"
          onChange={onChange}
          mentionWorkspaceId="workspace-1"
          onMentionFile={onMentionFile}
        />,
      );

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "see @src";
      fireEvent.input(textbox);
      await screen.findByRole("button", { name: "src/renderer/App.tsx" });

      fireEvent.keyDown(textbox, { key: "ArrowDown" });
      fireEvent.keyDown(textbox, { key: "Enter" });

      expect(onMentionFile).toHaveBeenCalledWith("src/renderer/main.tsx", false);
      expect(textbox.textContent).toBe("see ");
      expect(onChange).toHaveBeenLastCalledWith("see ");
    });

    it("wraps selection from the last result back to the first on ArrowDown", async () => {
      mocks.searchFiles.mockImplementation(mockFileMentionSearch);
      const onMentionFile = vi.fn();

      render(
        <RichComposer placeholder="Type a message…" mentionWorkspaceId="workspace-1" onMentionFile={onMentionFile} />,
      );

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "@src";
      fireEvent.input(textbox);
      await screen.findByRole("button", { name: "src/renderer/App.tsx" });

      fireEvent.keyDown(textbox, { key: "ArrowDown" });
      fireEvent.keyDown(textbox, { key: "ArrowDown" });
      fireEvent.keyDown(textbox, { key: "Enter" });

      expect(onMentionFile).toHaveBeenCalledWith("src/renderer/App.tsx", false);
    });

    it("inserts the selected file with Tab", async () => {
      mocks.searchFiles.mockImplementation(mockFileMentionSearch);
      const onMentionFile = vi.fn();

      render(
        <RichComposer placeholder="Type a message…" mentionWorkspaceId="workspace-1" onMentionFile={onMentionFile} />,
      );

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "@docs";
      fireEvent.input(textbox);
      await screen.findByRole("button", { name: "docs/coding-guide.md" });

      fireEvent.keyDown(textbox, { key: "Tab" });

      expect(onMentionFile).toHaveBeenCalledWith("docs/coding-guide.md", false);
      expect(textbox.textContent).toBe("");
    });

    it("closes the mention menu on Escape without inserting", async () => {
      mocks.searchFiles.mockImplementation(mockFileMentionSearch);
      const onMentionFile = vi.fn();

      render(
        <RichComposer placeholder="Type a message…" mentionWorkspaceId="workspace-1" onMentionFile={onMentionFile} />,
      );

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "@src";
      fireEvent.input(textbox);
      await screen.findByRole("button", { name: "src/renderer/App.tsx" });

      fireEvent.keyDown(textbox, { key: "Escape" });
      // The keyup must not re-sync the menu and reopen it (caret is still inside the token).
      fireEvent.keyUp(textbox, { key: "Escape" });

      expect(screen.queryByRole("button", { name: "src/renderer/App.tsx" })).toBeNull();
      // The menu must be fully dismissed, not merely re-searching with no rows yet.
      expect(screen.queryByText("Searching files…")).toBeNull();
      expect(onMentionFile).not.toHaveBeenCalled();
      expect(textbox.textContent).toBe("@src");
    });

    it("shows the empty state when no files match", async () => {
      mocks.searchFiles.mockImplementation(async () => []);

      render(<RichComposer placeholder="Type a message…" mentionWorkspaceId="workspace-1" onMentionFile={vi.fn()} />);

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "@zzz";
      fireEvent.input(textbox);

      expect(await screen.findByText("No matching files")).toBeTruthy();
    });

    it("shows the failed state when the file search fails", async () => {
      mocks.searchFiles.mockImplementation(async () => {
        throw new Error("daemon unavailable");
      });

      render(<RichComposer placeholder="Type a message…" mentionWorkspaceId="workspace-1" onMentionFile={vi.fn()} />);

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "@src";
      fireEvent.input(textbox);

      expect(await screen.findByText("Search failed")).toBeTruthy();
    });

    it("does not search on a bare @ token", async () => {
      mocks.searchFiles.mockImplementation(mockFileMentionSearch);

      render(<RichComposer placeholder="Type a message…" mentionWorkspaceId="workspace-1" onMentionFile={vi.fn()} />);

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "@";
      fireEvent.input(textbox);

      expect(await screen.findByText("No matching files")).toBeTruthy();
      expect(mocks.searchFiles).not.toHaveBeenCalled();
    });

    it("inserts the full token when the caret is mid-token", async () => {
      mocks.searchFiles.mockImplementation(mockFileMentionSearch);
      const onMentionFile = vi.fn();

      render(
        <RichComposer placeholder="Type a message…" mentionWorkspaceId="workspace-1" onMentionFile={onMentionFile} />,
      );

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "see @main.tsx";
      setComposerCaretOffset(textbox, 9);
      fireEvent.input(textbox);
      await screen.findByRole("button", { name: "src/renderer/main.tsx" });

      fireEvent.keyDown(textbox, { key: "Enter" });

      expect(onMentionFile).toHaveBeenCalledWith("src/renderer/main.tsx", false);
      expect(textbox.textContent).toBe("see ");
    });

    it("closes the mention menu and submits when Enter is pressed with no results", async () => {
      const onSubmit = vi.fn();
      mocks.searchFiles.mockImplementation(async () => []);

      render(
        <RichComposer
          placeholder="Type a message…"
          onSubmit={onSubmit}
          mentionWorkspaceId="workspace-1"
          onMentionFile={vi.fn()}
        />,
      );

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "@zzz";
      fireEvent.input(textbox);
      await screen.findByText("No matching files");

      fireEvent.keyDown(textbox, { key: "Enter" });

      expect(onSubmit).toHaveBeenCalledWith("@zzz");
      expect(screen.queryByText("No matching files")).toBeNull();
    });

    it("does not submit when Enter is pressed after the search failed", async () => {
      const onSubmit = vi.fn();
      mocks.searchFiles.mockImplementation(async () => {
        throw new Error("daemon unavailable");
      });

      render(
        <RichComposer
          placeholder="Type a message…"
          onSubmit={onSubmit}
          mentionWorkspaceId="workspace-1"
          onMentionFile={vi.fn()}
        />,
      );

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "@src";
      fireEvent.input(textbox);
      await screen.findByText("Search failed");

      fireEvent.keyDown(textbox, { key: "Enter" });

      expect(onSubmit).not.toHaveBeenCalled();
      expect(textbox.textContent).toBe("@src");
    });

    it("does not submit while mention results are still loading", async () => {
      const onSubmit = vi.fn();
      mocks.searchFiles.mockImplementation(() => new Promise<FileSearchResult[]>(() => {}));

      render(
        <RichComposer
          placeholder="Type a message…"
          onSubmit={onSubmit}
          mentionWorkspaceId="workspace-1"
          onMentionFile={vi.fn()}
        />,
      );

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "@src";
      fireEvent.input(textbox);
      await screen.findByText("Searching files…");

      fireEvent.keyDown(textbox, { key: "Enter" });

      expect(onSubmit).not.toHaveBeenCalled();
      expect(textbox.textContent).toBe("@src");
    });

    it("shows the searching state while results are pending", async () => {
      mocks.searchFiles.mockImplementation(() => new Promise<FileSearchResult[]>(() => {}));

      render(<RichComposer placeholder="Type a message…" mentionWorkspaceId="workspace-1" onMentionFile={vi.fn()} />);

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "@src";
      fireEvent.input(textbox);

      expect(await screen.findByText("Searching files…")).toBeTruthy();
    });

    it("clears stale results while a new query is in flight", async () => {
      mocks.searchFiles.mockImplementation((query: string) => {
        if (query === "main") {
          return Promise.resolve([{ path: "src/renderer/main.tsx", highlightedPathIndexes: [] }]);
        }
        return new Promise<FileSearchResult[]>(() => {});
      });

      render(<RichComposer placeholder="Type a message…" mentionWorkspaceId="workspace-1" onMentionFile={vi.fn()} />);

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "@main";
      fireEvent.input(textbox);
      await screen.findByRole("button", { name: "src/renderer/main.tsx" });

      textbox.innerText = "@mainx";
      setComposerCaretOffset(textbox, textbox.innerText.length);
      fireEvent.input(textbox);

      expect(await screen.findByText("Searching files…")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "src/renderer/main.tsx" })).toBeNull();
    });

    it("wraps ArrowUp from the first result to the last", async () => {
      mocks.searchFiles.mockImplementation(mockFileMentionSearch);
      const onMentionFile = vi.fn();

      render(
        <RichComposer placeholder="Type a message…" mentionWorkspaceId="workspace-1" onMentionFile={onMentionFile} />,
      );

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "@src";
      fireEvent.input(textbox);
      await screen.findByRole("button", { name: "src/renderer/App.tsx" });

      fireEvent.keyDown(textbox, { key: "ArrowUp" });
      fireEvent.keyDown(textbox, { key: "Enter" });

      expect(onMentionFile).toHaveBeenCalledWith("src/renderer/main.tsx", false);
    });

    it("clamps the selection when results shrink", async () => {
      mocks.searchFiles.mockImplementation(mockFileMentionSearch);
      const onMentionFile = vi.fn();

      render(
        <RichComposer placeholder="Type a message…" mentionWorkspaceId="workspace-1" onMentionFile={onMentionFile} />,
      );

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "@src";
      fireEvent.input(textbox);
      await screen.findByRole("button", { name: "src/renderer/App.tsx" });
      fireEvent.keyDown(textbox, { key: "ArrowDown" });

      textbox.innerText = "@main";
      setComposerCaretOffset(textbox, textbox.innerText.length);
      fireEvent.input(textbox);
      await screen.findByRole("button", { name: "src/renderer/main.tsx" });

      fireEvent.keyDown(textbox, { key: "Enter" });

      expect(onMentionFile).toHaveBeenCalledWith("src/renderer/main.tsx", false);
    });

    it("closes the mention menu when the @ token is removed", async () => {
      mocks.searchFiles.mockImplementation(mockFileMentionSearch);

      render(<RichComposer placeholder="Type a message…" mentionWorkspaceId="workspace-1" onMentionFile={vi.fn()} />);

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "@main";
      fireEvent.input(textbox);
      await screen.findByRole("button", { name: "src/renderer/main.tsx" });

      textbox.innerText = "main";
      fireEvent.keyUp(textbox, { key: "Backspace" });

      expect(screen.queryByRole("button", { name: "src/renderer/main.tsx" })).toBeNull();
    });

    it("inserts the mentioned file when a result is clicked", async () => {
      mocks.searchFiles.mockImplementation(mockFileMentionSearch);
      const onMentionFile = vi.fn();

      render(
        <RichComposer placeholder="Type a message…" mentionWorkspaceId="workspace-1" onMentionFile={onMentionFile} />,
      );

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "@docs";
      fireEvent.input(textbox);

      fireEvent.click(await screen.findByRole("button", { name: "docs/coding-guide.md" }));

      expect(onMentionFile).toHaveBeenCalledWith("docs/coding-guide.md", false);
      expect(textbox.textContent).toBe("");
    });

    it("inserts a folder mention with isDirectory true", async () => {
      mocks.searchFiles.mockImplementation(async () => [
        { path: "src/components", highlightedPathIndexes: [0, 1, 2], isDirectory: true },
      ]);
      const onMentionFile = vi.fn();

      render(
        <RichComposer placeholder="Type a message…" mentionWorkspaceId="workspace-1" onMentionFile={onMentionFile} />,
      );

      const textbox = screen.getByRole("textbox", { name: "Type a message…" });
      textbox.innerText = "@src/comp";
      fireEvent.input(textbox);
      await screen.findByRole("button", { name: "src/components" });

      fireEvent.keyDown(textbox, { key: "Enter" });

      expect(onMentionFile).toHaveBeenCalledWith("src/components", true);
      expect(textbox.textContent).toBe("");
    });
  });
});

describe("clipboard images", () => {
  it("passes image files to attachments without inserting clipboard text", () => {
    const onImagesPaste = vi.fn();
    const onPasteBlock = vi.fn();
    render(<RichComposer placeholder="Images" onImagesPaste={onImagesPaste} onPasteBlock={onPasteBlock} />);
    const file = new File(["image"], "clipboard.png", { type: "image/png" });
    fireEvent.paste(screen.getByRole("textbox"), {
      clipboardData: { files: [file], getData: () => "fallback\ntext" },
    });
    expect(onImagesPaste).toHaveBeenCalledWith([file]);
    expect(onPasteBlock).not.toHaveBeenCalled();
  });

  it("ignores image paste when disabled", () => {
    const onImagesPaste = vi.fn();
    render(<RichComposer placeholder="Images" disabled onImagesPaste={onImagesPaste} />);
    fireEvent.paste(screen.getByRole("textbox"), {
      clipboardData: { files: [new File(["image"], "x.png", { type: "image/png" })], getData: () => "" },
    });
    expect(onImagesPaste).not.toHaveBeenCalled();
  });
});
