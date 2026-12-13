import { EMPTY_QUESTION_DRAFT, type QuestionDraft } from "@yishan-io/core/agentChat";
import { create } from "zustand";

/** The answers the user prepares for one set of questions. */
export type QuestionSetDraft = {
  /** The question shown. */
  current: number;
  /** By question, in order; an untouched one may be missing. */
  answers: QuestionDraft[];
};

/** A set the user has not touched. */
export const EMPTY_SET_DRAFT: QuestionSetDraft = { current: 0, answers: [] };

type QuestionSetStoreState = {
  /** By request id, so they are still there after a look at another tab. */
  drafts: Record<string, QuestionSetDraft>;
  showQuestion: (requestId: string, index: number) => void;
  /** Keeps the draft answer to the question shown. */
  setAnswer: (requestId: string, answer: QuestionDraft) => void;
  /** Forgets a set that was answered or dismissed. */
  forget: (requestId: string) => void;
};

/** The answers to pending sets of questions, until they are submitted (client state). */
export const useQuestionSetStore = create<QuestionSetStoreState>((set) => ({
  drafts: {},
  showQuestion: (requestId, current) =>
    set(({ drafts }) => ({
      drafts: { ...drafts, [requestId]: { ...(drafts[requestId] ?? EMPTY_SET_DRAFT), current } },
    })),
  setAnswer: (requestId, answer) =>
    set(({ drafts }) => {
      const { current, answers } = drafts[requestId] ?? EMPTY_SET_DRAFT;
      const length = Math.max(answers.length, current + 1);
      const next = Array.from({ length }, (_, index) =>
        index === current ? answer : (answers[index] ?? EMPTY_QUESTION_DRAFT),
      );
      return { drafts: { ...drafts, [requestId]: { current, answers: next } } };
    }),
  forget: (requestId) =>
    set(({ drafts }) => {
      const { [requestId]: _forgotten, ...rest } = drafts;
      return { drafts: rest };
    }),
}));
