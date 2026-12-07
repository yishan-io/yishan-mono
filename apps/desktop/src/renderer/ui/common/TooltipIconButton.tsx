import { IconButton, type IconButtonProps, Tooltip } from "@mui/material";

type Props = IconButtonProps & {
  /** Names the button and shows as its tooltip. */
  label: string;
};

/**
 * An icon button that says what it does on hover, also while disabled. A disabled button gets no pointer events, so
 * the tooltip sits on a wrapping span, kept in both states so the button is never remounted. The tooltip describes
 * the span rather than naming it: the button keeps the only label.
 */
export function TooltipIconButton({ label, ...props }: Props) {
  return (
    <Tooltip title={label} describeChild>
      <span>
        <IconButton aria-label={label} {...props} />
      </span>
    </Tooltip>
  );
}
