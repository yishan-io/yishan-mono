import { TextField } from "@mui/material";
import { type KeyboardEvent, useState } from "react";

type Props = {
  placeholder: string;
  /** Takes an empty question: explain the quote. */
  allowEmpty?: boolean;
  autoFocus?: boolean;
  /** Resolves to whether the question was asked; the text stays when it was not. */
  onAsk: (question: string) => Promise<boolean>;
};

/** Takes a question: Enter asks, Shift+Enter starts a new line. */
export function QuestionField({ placeholder, allowEmpty = false, autoFocus, onAsk }: Props) {
  const [question, setQuestion] = useState("");
  const [isAsking, setIsAsking] = useState(false);

  const handleKeyDown = async (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (isAsking || (!allowEmpty && !question.trim())) return;
    setIsAsking(true);
    const isAsked = await onAsk(question.trim());
    setIsAsking(false);
    if (isAsked) setQuestion("");
  };

  return (
    <TextField
      multiline
      fullWidth
      maxRows={8}
      autoFocus={autoFocus}
      value={question}
      placeholder={placeholder}
      onChange={(event) => setQuestion(event.target.value)}
      onKeyDown={(event) => void handleKeyDown(event)}
      slotProps={{ htmlInput: { "aria-label": placeholder } }}
    />
  );
}
