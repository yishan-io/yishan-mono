import { Button } from "@mui/material";
import { LuPlus } from "react-icons/lu";

type Props = {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  "data-testid"?: string;
};

/**
 * A page's one Add or Create entry, at the right end of its heading: a settings page's `SettingsSectionHeader`
 * `action`, a main-area page's `PageHeader` `actions`. Never inside a card or list, so every page offers it in the
 * same place.
 */
export function AddButton({ label, onClick, disabled, "data-testid": testId }: Props) {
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
