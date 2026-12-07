import { Box, IconButton, Popover, Tooltip } from "@mui/material";
import { TaskTagChip } from "@renderer/ui/task/TaskTagChip";
import type { TagRef } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuPlus } from "react-icons/lu";
import { useLocalTaskTagCatalog } from "../../hooks/useLocalTaskCatalogs";
import { useLocalTaskMutation } from "../../hooks/useLocalTaskMutation";
import { useLocalTaskMutationState } from "../../hooks/useLocalTaskMutationState";
import { createLocalTaskTag } from "../../mutations/tagMutations";
import { TagSelector } from "./TagSelector";

const NO_TAGS: TagRef[] = [];

type Props = {
  tagRefs?: TagRef[];
  onTagIdsChange: (tagIds: string[]) => unknown;
  /** Called with the message when creating a tag or applying the change fails. */
  onError?: (message: string) => void;
  disabled?: boolean;
};

/**
 * Renders task tags as a row of chips with an add button.
 * Clicking any chip or the add button opens the tag selector popover.
 */
export function TagsEditor({ tagRefs = NO_TAGS, onTagIdsChange, onError, disabled = false }: Props) {
  const { catalog: tagCatalog } = useLocalTaskTagCatalog();
  const { isMutationLoading } = useLocalTaskMutationState();
  const isDisabled = disabled || isMutationLoading;
  const { mutateAsync: createTag } = useLocalTaskMutation(createLocalTaskTag);
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);

  const selectedTags = useMemo(
    () =>
      tagRefs.map((ref) => ({
        id: ref.id,
        name: tagCatalog.find((entry) => entry.id === ref.id)?.name ?? ref.name ?? ref.id,
      })),
    [tagRefs, tagCatalog],
  );

  const handleOpen = useCallback(() => {
    if (isDisabled) return;
    setIsOpen(true);
  }, [isDisabled]);

  const handleClose = useCallback(() => setIsOpen(false), []);

  const reportError = useCallback(
    (error: unknown) => {
      const message = getErrorMessage(error);
      console.error("[TagsEditor] tag update failed", message);
      onError?.(message);
    },
    [onError],
  );

  const handleChange = useCallback(
    async (tagIds: string[]) => {
      try {
        await onTagIdsChange(tagIds);
      } catch (error) {
        reportError(error);
      }
    },
    [onTagIdsChange, reportError],
  );

  const handleCreate = useCallback(
    async (name: string) => {
      try {
        const tag = await createTag(name);
        // The daemon may answer with an existing tag.
        await onTagIdsChange([...new Set([...tagRefs.map((ref) => ref.id), tag.id])]);
        return tag;
      } catch (error) {
        reportError(error);
        return null;
      }
    },
    [createTag, onTagIdsChange, reportError, tagRefs],
  );

  return (
    <Box ref={anchorRef} sx={{ display: "flex", alignItems: "center", gap: 0.5, flexWrap: "wrap", minWidth: 0 }}>
      {selectedTags.map((ref) => (
        <TaskTagChip
          key={ref.id}
          tag={ref}
          tagCatalog={tagCatalog}
          chipProps={{
            onClick: handleOpen,
            clickable: !isDisabled,
            disabled: isDisabled,
          }}
        />
      ))}
      <Tooltip title={t("localTask.tags.add")}>
        <Box component="span">
          <IconButton
            size="small"
            disabled={isDisabled}
            aria-label={t("localTask.tags.add")}
            onClick={handleOpen}
            sx={{ width: 22, height: 22 }}
          >
            <LuPlus size={14} />
          </IconButton>
        </Box>
      </Tooltip>

      <Popover
        open={isOpen}
        anchorEl={() => anchorRef.current}
        anchorOrigin={{ horizontal: "left", vertical: "bottom" }}
        transformOrigin={{ horizontal: "left", vertical: "top" }}
        onClose={handleClose}
        slotProps={{ paper: { sx: { width: 240, height: 300, display: "flex", flexDirection: "column", p: 1 } } }}
      >
        <Box sx={{ display: "flex", flex: 1, minHeight: 0 }}>
          <TagSelector tags={selectedTags} disabled={isDisabled} onChange={handleChange} onCreate={handleCreate} />
        </Box>
      </Popover>
    </Box>
  );
}
