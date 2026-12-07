import { Stack, Typography } from "@mui/material";
import { type ReactNode, useId } from "react";
import { FieldLabel } from "./FieldLabel";

/** The ids a field's control takes so its label names it. */
export type FormFieldIds = {
  /** Give to the control's input: `id` on a TextField or Autocomplete. */
  id: string;
  /** Give to a select as `slotProps={{ select: { labelId } }}`; the label is not a `<label>` for it. */
  labelId: string;
};

type Props = {
  label: ReactNode;
  /** One line under the control saying what the value is for or what it accepts. */
  help?: ReactNode;
  /** Replaces the help while set. */
  error?: string | null;
  /** The control. A function gets the ids that tie it to the label. */
  children: ReactNode | ((ids: FormFieldIds) => ReactNode);
};

/** One form field: a label above its control, and help or an error below it. */
export function FormField({ label, help, error, children }: Props) {
  const id = useId();
  const ids = { id, labelId: `${id}-label` };
  const note = error || help;

  return (
    <Stack spacing={0.75} sx={{ minWidth: 0 }}>
      <FieldLabel htmlFor={typeof children === "function" ? ids.id : undefined} id={ids.labelId}>
        {label}
      </FieldLabel>
      {typeof children === "function" ? children(ids) : children}
      {note ? (
        <Typography variant="caption" sx={{ color: error ? "error.main" : "text.secondary" }}>
          {note}
        </Typography>
      ) : null}
    </Stack>
  );
}
