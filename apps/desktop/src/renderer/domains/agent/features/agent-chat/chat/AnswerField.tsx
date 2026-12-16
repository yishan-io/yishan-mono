import { TextField } from "@mui/material";
import { pickOption, type QuestionDraft } from "@yishan-io/core/agentChat";
import type { UIQuestion } from "@yishan-io/core/daemon/generated";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { OptionList } from "./OptionList";

type Props = {
  question: UIQuestion;
  draft: QuestionDraft;
  onChange: (draft: QuestionDraft) => void;
};

/** Takes the answer to one question of the set. */
export function AnswerField({ question, draft, onChange }: Props) {
  const { t } = useTranslation();
  const [startedWithText] = useState(draft.usesText);

  if (question.kind === "confirm") {
    return (
      <OptionList
        options={[
          { value: "confirm", label: t("common.actions.confirm") },
          { value: "decline", label: t("agentChat.askUser.prompt.decline") },
        ]}
        mark="radio"
        isPicked={({ value }) => draft.confirmed === (value === "confirm")}
        onPick={({ value }) => onChange({ ...draft, confirmed: value === "confirm" })}
      />
    );
  }

  if (question.kind === "text" || draft.usesText) {
    return (
      <TextField
        fullWidth
        multiline
        minRows={3}
        // Only when own text was just asked for: arrow keys that pass this question stay on the tabs.
        autoFocus={draft.usesText && !startedWithText}
        placeholder={question.placeholder}
        value={draft.text}
        onChange={(event) => onChange({ ...draft, text: event.target.value })}
        slotProps={{ htmlInput: { "aria-label": question.text } }}
      />
    );
  }

  return (
    <OptionList
      options={(question.options ?? []).map(({ title, description }) => ({ value: title, label: title, description }))}
      mark={question.allowMultiple ? "checkbox" : "radio"}
      isPicked={({ value }) => draft.picked.includes(value)}
      onPick={({ value }) => onChange(pickOption(question, draft, value))}
      onCustomResponse={question.allowFreeform ? () => onChange({ ...draft, usesText: true }) : undefined}
    />
  );
}
