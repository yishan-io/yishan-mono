import { Alert, TextField } from "@mui/material";
import type { Tag } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocalTaskTagCatalog } from "../../hooks/useLocalTaskCatalogs";
import { useLocalTaskMutation } from "../../hooks/useLocalTaskMutation";
import { useLocalTaskMutationState } from "../../hooks/useLocalTaskMutationState";
import { renameLocalTaskTag } from "../../mutations/tagMutations";

type Props = {
  tag: Tag;
  onClose: () => void;
  onError: (message: string | null) => void;
};

/** Edits a tag name; Enter renames the tag, Escape or blur discards the change. */
export function TagNameField({ tag, onClose, onError }: Props) {
  const { t } = useTranslation();
  const { catalog } = useLocalTaskTagCatalog();
  const { isMutationLoading } = useLocalTaskMutationState();
  const { mutateAsync: renameTag } = useLocalTaskMutation(renameLocalTaskTag);
  const [name, setName] = useState(tag.name);
  const [isRenaming, setIsRenaming] = useState(false);
  const isMergeTarget = catalog.some(
    (entry) => entry.id !== tag.id && entry.name.toLocaleLowerCase() === name.trim().toLocaleLowerCase(),
  );

  const handleCancel = () => {
    if (isRenaming) return;
    onError(null);
    onClose();
  };

  const handleRename = async () => {
    if (isRenaming) return;
    const nextName = name.trim();
    if (!nextName) {
      onError(t("localTask.tags.settings.nameRequired"));
      return;
    }
    setIsRenaming(true);
    onError(null);
    try {
      await renameTag({ id: tag.id, name: nextName });
      onClose();
    } catch (error) {
      onError(getErrorMessage(error));
    } finally {
      setIsRenaming(false);
    }
  };

  return (
    <>
      <TextField
        autoFocus
        slotProps={{
          htmlInput: { "aria-label": t("localTask.tags.settings.rename", { tag: tag.name }) },
          input: { sx: { "& .MuiInputBase-input": { py: 0.25 } } },
        }}
        disabled={isMutationLoading || isRenaming}
        fullWidth
        placeholder={t("localTask.tags.settings.renamePlaceholder")}
        size="small"
        value={name}
        onBlur={handleCancel}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void handleRename();
          }
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            handleCancel();
          }
        }}
      />
      {isMergeTarget ? (
        <Alert severity="warning" sx={{ mt: 0.5 }}>
          {t("localTask.tags.settings.mergeWarning", { tag: name.trim() })}
        </Alert>
      ) : null}
    </>
  );
}
