import { Typography } from "@mui/material";
import type { ReactNode } from "react";

type Props = {
  children: ReactNode;
  /** The id of the control this label names; renders a `<label>` when set. */
  htmlFor?: string;
  id?: string;
};

/** A field's label, set above its control rather than inside it. */
export function FieldLabel({ children, htmlFor, id }: Props) {
  return (
    <Typography
      variant="body2"
      component={htmlFor ? "label" : "span"}
      htmlFor={htmlFor}
      id={id}
      sx={{ display: "block", fontWeight: 500, color: "text.primary" }}
    >
      {children}
    </Typography>
  );
}
