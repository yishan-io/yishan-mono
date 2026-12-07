import { ContentDialog } from "@renderer/ui/common/ContentDialog";
import { useTranslation } from "react-i18next";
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
    <ContentDialog open title={t("settings.memory.history.title", { scope: scopeName })} onClose={onClose}>
      <MemoryHistoryList target={target} />
    </ContentDialog>
  );
}
