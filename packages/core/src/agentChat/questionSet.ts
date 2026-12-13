import type { UIAnswer, UIQuestion, UIRequest } from "../daemon/generated";

/** What the user has entered for one question of a set, before the set is submitted. */
export type QuestionDraft = {
  /** The picked options' titles. */
  picked: string[];
  /** The user's own text, or a text question's answer. */
  text: string;
  /** The own text answers the choice instead of the picked options; both are kept. */
  usesText: boolean;
  /** A yes/no question's answer, once given. */
  confirmed?: boolean;
};

/** The draft of a question the user has not touched. */
export const EMPTY_QUESTION_DRAFT: QuestionDraft = { picked: [], text: "", usesText: false };

/** The answers to a request, as agentSession.respondUi takes them. */
export type RequestAnswers = { answer: UIAnswer; moreAnswers?: UIAnswer[] };

/** Every question of a request, in order. */
export function requestQuestions(request: UIRequest): UIQuestion[] {
  return [request.question, ...(request.more ?? [])];
}

/** The draft after a tap on an option: a multiple choice ticks or unticks it, a single choice moves to it. */
export function pickOption(question: UIQuestion, draft: QuestionDraft, title: string): QuestionDraft {
  if (!question.allowMultiple) return { ...draft, picked: [title], usesText: false };
  const picked = draft.picked.includes(title)
    ? draft.picked.filter((other) => other !== title)
    : [...draft.picked, title];
  return { ...draft, picked, usesText: false };
}

/** The answer a draft gives, or null while the question is unanswered. */
export function draftAnswer(question: UIQuestion, draft: QuestionDraft): UIAnswer | null {
  if (question.kind === "confirm") {
    return draft.confirmed === undefined ? null : { confirmed: draft.confirmed };
  }

  if (question.kind === "text" || draft.usesText) {
    const text = draft.text.trim();
    return text ? { text } : null;
  }
  // In the options' order, whatever order they were ticked in.
  const selections = (question.options ?? []).map(({ title }) => title).filter((title) => draft.picked.includes(title));
  return selections.length > 0 ? { selections } : null;
}

/** The answers to the whole set, or null while a question is unanswered. */
export function setAnswers(questions: UIQuestion[], drafts: readonly QuestionDraft[]): RequestAnswers | null {
  const answers: UIAnswer[] = [];
  for (const [index, question] of questions.entries()) {
    const answer = draftAnswer(question, drafts[index] ?? EMPTY_QUESTION_DRAFT);
    if (!answer) return null;
    answers.push(answer);
  }
  const [answer, ...moreAnswers] = answers;
  return answer ? { answer, moreAnswers } : null;
}
