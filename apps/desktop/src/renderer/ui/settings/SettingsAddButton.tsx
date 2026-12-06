import { Button } from "@mui/material";
import { LuPlus } from "react-icons/lu";

type Props = {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  "data-testid"?: string;
};

/**
 * A settings page's one Add or Create entry. It goes in the page heading's `action`, never inside the card, so every
 * page offers it in the same place.
 */
export function SettingsAddButton({ label, onClick, disabled, "data-testid": testId }: Props) {
  return (
    <Button
      size="small"
      color="primary"
      startIcon={<LuPlus />}
      disabled={disabled}
      onClick={onClick}
      data-testid={testId}
    >
      {label}
    </Button>
  );
}
