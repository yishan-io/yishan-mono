import { Dialog, DialogContent, DialogTitle, IconButton } from "@mui/material";
import { useTranslation } from "react-i18next";
import { PiXBold } from "react-icons/pi";
import type { MemoryTarget } from "../../queries/memoryQueries";
import { MemoryHistoryList } from "./MemoryHistoryList";

type Props = {
  target: MemoryTarget;
  /** The scope's name, as the scope selector shows it. */
  scopeName: string;
  onClose: () => void;
};

/** The change history of one memory scope, where a batch of changes can be undone. */
export function MemoryHistoryDialog({ target, scopeName, onClose }: Props) {
  const { t } = useTranslation();
  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle
        variant="subtitle1"
        sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, py: 1, pl: 2, pr: 1 }}
      >
        {t("settings.memory.history.title", { scope: scopeName })}
        <IconButton size="small" onClick={onClose} aria-label={t("common.actions.close")}>
          <PiXBold size={14} />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers sx={{ py: 0 }}>
        <MemoryHistoryList target={target} />
      </DialogContent>
    </Dialog>
  );
}
