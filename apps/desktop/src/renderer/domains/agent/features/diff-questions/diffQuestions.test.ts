import { afterEach, describe, expect, it, vi } from "vitest";
import { type AgentSession, agentSessionStore } from "../../state/agentSessionStore";
import { composerInboxStore } from "../../state/composerInboxStore";
import { diffQuestionStore } from "../../state/diffQuestionStore";
import { diffQuestions } from "./diffQuestions";

const workspace = vi.hoisted(() => ({ localPath: "/repo" as string | undefined }));

vi.mock("@renderer/domains/workspace", () => ({
  getWorkspace: (id: string) =>
    id === "ws" && workspace.localPath ? { id, localPath: workspace.localPath } : undefined,
}));
vi.mock("./DiffQuestionPanel", () => ({ DiffQuestionPanel: () => null }));

const initialSessions = agentSessionStore.getState();
const initialInbox = composerInboxStore.getState();
const initialDiffQuestions = diffQuestionStore.getState();

afterEach(() => {
  agentSessionStore.setState(initialSessions, true);
  composerInboxStore.setState(initialInbox, true);
  diffQuestionStore.setState(initialDiffQuestions, true);
  workspace.localPath = "/repo";
});

const quote = { text: "+const a = 1;", file: { path: "src/a.ts", side: "new" as const, startLine: 2, endLine: 2 } };
const target = { diffKey: "diff", workspaceId: "ws" };
const quoted = "src/a.ts:2\n```diff\n+const a = 1;\n```\n\n";

function chat(id: string): AgentSession {
  return { id, workspaceId: "ws", cwd: "/repo", title: id, view: "full", status: "live" };
}

describe("diffQuestions.askInChat", () => {
  it("quotes the lines into the chat chosen in the diff's panel, shows it and asks for the focus", () => {
    agentSessionStore.setState({
      sessions: { seen: chat("seen"), chosen: chat("chosen") },
      viewedSessionIds: { seen: true },
    });
    diffQuestionStore.setState({ panels: { diff: { isOpen: true, draft: null, chosenSessionId: "chosen" } } });

    diffQuestions.askInChat(target, quote);

    const inbox = composerInboxStore.getState();
    expect(inbox.pendingText).toEqual({ chosen: [quoted] });
    expect(inbox.focusRequested).toEqual({ chosen: true });
    expect(agentSessionStore.getState().sessions.chosen?.shouldSelect).toBe(true);
  });

  it("takes the workspace's chat when none was chosen, and opens one when there is none", () => {
    agentSessionStore.setState({ sessions: { only: chat("only") } });
    diffQuestions.askInChat(target, quote);
    expect(composerInboxStore.getState().pendingText.only).toEqual([quoted]);

    agentSessionStore.setState(initialSessions, true);
    diffQuestions.askInChat(target, quote);
    const opened = Object.values(agentSessionStore.getState().sessions);
    expect(opened).toHaveLength(1);
    expect(opened[0]).toMatchObject({ workspaceId: "ws", cwd: "/repo" });
    expect(composerInboxStore.getState().pendingText[opened[0]?.id ?? ""]).toEqual([quoted]);
  });

  it("does nothing while the workspace is not loaded", () => {
    workspace.localPath = undefined;
    diffQuestions.askInChat(target, quote);

    expect(composerInboxStore.getState().pendingText).toEqual({});
    expect(agentSessionStore.getState().sessions).toEqual({});
  });
});
