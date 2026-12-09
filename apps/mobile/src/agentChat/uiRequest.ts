import type { UIAnswer, UIRequest } from "@yishan-io/core/daemon/generated";

/** How the phone asks a pending question, the same ways the desktop does. */
export type RequestForm =
  | { kind: "confirm" }
  | { kind: "text"; placeholder: string }
  | {
      kind: "choice";
      options: { title: string; description?: string }[];
      isMultiple: boolean;
      allowsText: boolean;
    };

/** The form for a request: yes/no, free text, or options (one or several, maybe with own text). */
export function requestForm(request: UIRequest): RequestForm {
  const { question } = request;
  if (question.kind === "confirm") return { kind: "confirm" };
  if (question.kind === "text") return { kind: "text", placeholder: question.placeholder ?? "" };
  return {
    kind: "choice",
    options: question.options ?? [],
    isMultiple: question.allowMultiple ?? false,
    allowsText: question.allowFreeform ?? false,
  };
}

/** The answer to a yes/no request. */
export const confirmAnswer = (confirmed: boolean): UIAnswer => ({ confirmed });

/** The answer with the picked options' titles; no pick cancels. */
export function selectionAnswer(titles: string[]): UIAnswer {
  return titles.length > 0 ? { selections: titles } : { cancelled: true };
}

/** The answer with the user's own text. */
export const textAnswer = (text: string): UIAnswer => ({ text });

/** Leaves the question unanswered, as the desktop's cancel. */
export const cancelAnswer: UIAnswer = { cancelled: true };
