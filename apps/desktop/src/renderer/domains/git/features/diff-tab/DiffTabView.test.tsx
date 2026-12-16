// @vitest-environment jsdom

import {
  type DiffQuestions,
  DiffQuestionsContext,
  type DiffQuestionTarget,
} from "@renderer/app/contracts/diffQuestions";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { SideQuestionQuote } from "@yishan-io/core/daemon/generated";
import { type ReactNode, useEffect, useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { diffSessionStore } from "../../state/diffSessionStore";
import { DiffTabView } from "./DiffTabView";

const quote: SideQuestionQuote = {
  text: "+const a = 1;",
  file: { path: "src/a.ts", side: "new", startLine: 2, endLine: 2 },
};

type ViewerProps = { onSelectLines?: (selected: SideQuestionQuote | null) => void };

/** Draws the diff as Pierre does: a diffs-container whose shadow root marks the selected line. */
function FakeDiff({ onSelectLines, children }: ViewerProps & { children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const diff = document.createElement("diffs-container");
    diff.attachShadow({ mode: "open" }).innerHTML = '<div data-selected-line="single">const a = 1;</div>';
    host.current?.append(diff);
  }, []);

  return (
    <>
      <div ref={host} />
      {onSelectLines ? (
        <>
          <button type="button" onClick={() => onSelectLines(quote)}>
            select {children}
          </button>
          <button type="button" onClick={() => onSelectLines(null)}>
            unselect
          </button>
        </>
      ) : null}
    </>
  );
}

vi.mock("./FileDiffViewer", () => ({
  FileDiffViewer: (props: ViewerProps) => <FakeDiff {...props}>file</FakeDiff>,
}));
vi.mock("./MultiFileDiffViewer", () => ({
  MultiFileDiffViewer: (props: ViewerProps) => <FakeDiff {...props}>files</FakeDiff>,
}));

const initial = diffSessionStore.getState();

function openDiff(files?: { path: string }[]): string {
  return diffSessionStore.getState().open({
    workspaceId: "w1",
    path: "src/a.ts",
    source: { kind: "workspace" },
    oldContent: "old",
    newContent: "new",
    isPreview: false,
    ...(files ? { files: files as never } : {}),
  });
}

function renderTab(key: string, questions: DiffQuestions | null) {
  render(
    <DiffQuestionsContext.Provider value={questions}>
      <DiffTabView sessionKey={key} active />
    </DiffQuestionsContext.Provider>,
  );
}

function fakeQuestions() {
  const Panel = vi.fn(({ diffKey }: DiffQuestionTarget) => <aside>panel of {diffKey}</aside>);
  return { Panel, ask: vi.fn(), askInChat: vi.fn() };
}

async function nextFrame() {
  await act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
}

afterEach(() => {
  cleanup();
  diffSessionStore.setState(initial, true);
  vi.clearAllMocks();
});

describe("DiffTabView", () => {
  it.each([
    ["single-file", undefined, "file"],
    ["multi-file", [{ path: "src/a.ts" }, { path: "src/b.ts" }], "files"],
  ])("asks aside about lines selected in a %s diff, and shows the panel beside it", async (_kind, files, label) => {
    const key = openDiff(files);
    const questions = fakeQuestions();
    renderTab(key, questions);
    expect(screen.getByText(`panel of ${key}`)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "common.actions.askAside" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: `select ${label}` }));
    await nextFrame();
    fireEvent.click(screen.getByRole("button", { name: "common.actions.askAside" }));

    expect(questions.ask).toHaveBeenCalledWith({ diffKey: key, workspaceId: "w1" }, quote);
    expect(questions.askInChat).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "common.actions.askAside" })).toBeNull();
  });

  it("quotes the selected lines into the chat", async () => {
    const key = openDiff();
    const questions = fakeQuestions();
    renderTab(key, questions);
    fireEvent.click(screen.getByRole("button", { name: "select file" }));
    await nextFrame();
    fireEvent.click(screen.getByRole("button", { name: "common.actions.askInChat" }));

    expect(questions.askInChat).toHaveBeenCalledWith({ diffKey: key, workspaceId: "w1" }, quote);
    expect(questions.ask).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "common.actions.askInChat" })).toBeNull();
  });

  it("hides Ask when the lines are unselected", async () => {
    renderTab(openDiff(), fakeQuestions());
    fireEvent.click(screen.getByRole("button", { name: "select file" }));
    await nextFrame();
    fireEvent.click(screen.getByRole("button", { name: "unselect" }));
    await nextFrame();

    expect(screen.queryByRole("button", { name: "common.actions.askAside" })).toBeNull();
    expect(screen.queryByRole("button", { name: "common.actions.askInChat" })).toBeNull();
  });

  it("offers no line selection without diff questions", () => {
    renderTab(openDiff(), null);

    expect(screen.queryByRole("button", { name: "select file" })).toBeNull();
    expect(screen.queryByRole("complementary")).toBeNull();
  });
});
