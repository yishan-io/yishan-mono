import { IconButton } from "@mui/material";
import { useTranslation } from "react-i18next";
import { LuX } from "react-icons/lu";

type Props = {
  onClose: () => void;
};

/** The close button at the top right of a dialog. */
export function DialogCloseButton({ onClose }: Props) {
  const { t } = useTranslation();
  return (
    <IconButton onClick={onClose} aria-label={t("common.actions.close")} sx={{ color: "text.secondary" }}>
      <LuX size={16} />
    </IconButton>
  );
}
