import { EMPTY_QUESTION_DRAFT, type QuestionDraft } from "@yishan-io/core/agentChat";
import type { Draft } from "immer";
import type { AgentPendingUiRequest } from "../chat/types";
import type { AgentChatStoreState } from "./agentChatStore";

/** The answers the user prepares for the pending set of questions. */
export type QuestionSetDraft = {
  /** The question shown. */
  current: number;
  /** By question, in order; a missing one is untouched. */
  answers: QuestionDraft[];
};

/** A set the user has not touched. */
export const EMPTY_QUESTION_SET_DRAFT: QuestionSetDraft = { current: 0, answers: [] };

/** The pending request and its draft answers, which stay until the request ends. */
export type QuestionActions = {
  setPendingUiRequest: (tabId: string, request: AgentPendingUiRequest) => void;
  clearPendingUiRequest: (tabId: string) => void;
  /** Shows another question of the pending set. */
  showQuestion: (tabId: string, index: number) => void;
  /** Keeps the draft answer to the question shown. */
  setQuestionDraft: (tabId: string, draft: QuestionDraft) => void;
};

/** Creates the pending request's actions without importing the store at runtime. */
export function createQuestionActions(
  set: (recipe: (state: Draft<AgentChatStoreState>) => void) => void,
): QuestionActions {
  return {
    setPendingUiRequest: (tabId, request) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        // A reattach brings the same request again.
        if (session.pendingUiRequest?.id !== request.id) {
          session.questionSetDraft = EMPTY_QUESTION_SET_DRAFT;
        }
        session.pendingUiRequest = request;
      });
    },

    clearPendingUiRequest: (tabId) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        session.pendingUiRequest = null;
        session.questionSetDraft = EMPTY_QUESTION_SET_DRAFT;
      });
    },

    showQuestion: (tabId, index) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (session?.pendingUiRequest?.questions?.[index]) session.questionSetDraft.current = index;
      });
    },

    setQuestionDraft: (tabId, draft) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        const questions = session?.pendingUiRequest?.questions;
        if (!session || !questions) return;
        const { current, answers } = session.questionSetDraft;
        session.questionSetDraft.answers = questions.map((_, index) =>
          index === current ? draft : (answers[index] ?? EMPTY_QUESTION_DRAFT),
        );
      });
    },
  };
}
