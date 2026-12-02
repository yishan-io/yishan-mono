import { IconButton, type IconButtonProps, Tooltip } from "@mui/material";

type Props = IconButtonProps & {
  /** Names the button and shows as its tooltip. */
  label: string;
};

/** An icon button that says what it does on hover, also while disabled. */
export function TooltipIconButton({ label, ...props }: Props) {
  return (
    <Tooltip title={label}>
      <span>
        <IconButton aria-label={label} {...props} />
      </span>
    </Tooltip>
  );
}
