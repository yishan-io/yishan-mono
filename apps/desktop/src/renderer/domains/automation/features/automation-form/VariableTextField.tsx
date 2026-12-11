import { Box, Stack, TextField } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { type ReactNode, useRef } from "react";
import { VariableMenu } from "./VariableMenu";

type Props = {
  label: ReactNode;
  help?: ReactNode;
  value: string;
  onChange: (value: string) => void;
  /** The trigger whose event variables the field can take. */
  trigger: { source: string; type: string };
  disabled: boolean;
  /** The text box: its placeholder, its rows (one line when absent) and its length limit. */
  input?: { placeholder?: string; rows?: { min: number; max: number }; maxLength?: number };
};

/** A text field whose text can take the trigger's event variables, inserted where the caret is. */
export function VariableTextField({ label, help, value, onChange, trigger, disabled, input = {} }: Props) {
  const { placeholder, rows, maxLength } = input;
  const inputRef = useRef<HTMLTextAreaElement | HTMLInputElement>(null);

  // Puts the variable where the caret is, or at the end.
  const insertVariable = (variable: string) => {
    const start = inputRef.current?.selectionStart ?? value.length;
    const end = inputRef.current?.selectionEnd ?? start;
    onChange(value.slice(0, start) + variable + value.slice(end));
  };

  return (
    <Stack spacing={0.5}>
      <FormField label={label} help={help}>
        {({ id }) => (
          <TextField
            id={id}
            inputRef={inputRef}
            fullWidth
            multiline={Boolean(rows)}
            minRows={rows?.min}
            maxRows={rows?.max}
            disabled={disabled}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder={placeholder}
            slotProps={maxLength ? { htmlInput: { maxLength } } : undefined}
          />
        )}
      </FormField>
      <Box>
        <VariableMenu trigger={trigger} disabled={disabled} onInsert={insertVariable} />
      </Box>
    </Stack>
  );
}
