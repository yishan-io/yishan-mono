import { Box, IconButton, Popover, Tooltip } from "@mui/material";
import { TaskTagChip } from "@renderer/ui/task/TaskTagChip";
import type { TagRef } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuPlus } from "react-icons/lu";
import { useLocalTaskTagCatalog } from "../../hooks/useLocalTaskCatalogs";
import { useLocalTaskMutationState } from "../../hooks/useLocalTaskMutationState";
import { useCreateLocalTaskTag, useUpdateLocalTaskTagColor } from "../../hooks/useLocalTaskMutations";
import { LocalTaskTagSelector } from "./LocalTaskTagSelector";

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
export function LocalTaskTagsInlineEditor({ tagRefs = NO_TAGS, onTagIdsChange, onError, disabled = false }: Props) {
  const { catalog: tagCatalog } = useLocalTaskTagCatalog();
  const { isMutationLoading } = useLocalTaskMutationState();
  const isDisabled = disabled || isMutationLoading;
  const { mutateAsync: createTag } = useCreateLocalTaskTag();
  const { mutateAsync: updateLocalTaskTagColor } = useUpdateLocalTaskTagColor();
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [selectorRevision, setSelectorRevision] = useState(0);
  const anchorRef = useRef<HTMLDivElement>(null);

  // The selector works with names; keep each name next to its ID to map the selection back.
  const selectedTags = useMemo(
    () =>
      tagRefs.map((ref) => ({
        id: ref.id,
        name: tagCatalog.find((entry) => entry.id === ref.id)?.name ?? ref.name ?? ref.id,
      })),
    [tagRefs, tagCatalog],
  );
  const selectedTagNames = useMemo(() => selectedTags.map((tag) => tag.name), [selectedTags]);

  const suggestions = useMemo(() => tagCatalog.map((e) => e.name), [tagCatalog]);

  const handleOpen = useCallback(() => {
    if (isDisabled) return;
    setIsOpen(true);
    setSelectorRevision((r) => r + 1);
  }, [isDisabled]);

  const handleClose = useCallback(() => setIsOpen(false), []);

  // Convert names → IDs, creating new tags as needed, then call onTagIdsChange.
  const handleSelectorChange = useCallback(
    (nextNames: string[]) => {
      void (async () => {
        try {
          const nextIds = await Promise.all(
            nextNames.map(async (name) => {
              const known =
                selectedTags.find((tag) => tag.name === name) ??
                tagCatalog.find((entry) => entry.name === name || entry.aliases.includes(name));
              return known?.id ?? (await createTag(name)).id;
            }),
          );
          await onTagIdsChange(nextIds);
        } catch (error) {
          const message = getErrorMessage(error);
          console.error("[LocalTaskTagsInlineEditor] tag update failed", message);
          onError?.(message);
        }
      })();
    },
    [selectedTags, tagCatalog, createTag, onTagIdsChange, onError],
  );

  // Bridge for TagColorPicker: first arg is a catalog ID (resolved inside the picker).
  const handleTagColorChange = useCallback(
    async (tagId: string, color: string | null) => {
      await updateLocalTaskTagColor({ id: tagId, color });
    },
    [updateLocalTaskTagColor],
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
            <LuPlus size={13} />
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
          <LocalTaskTagSelector
            tags={selectedTagNames}
            suggestions={suggestions}
            tagCatalog={tagCatalog}
            onChange={handleSelectorChange}
            onTagColorChange={handleTagColorChange}
            disabled={isDisabled}
            label={t("localTask.fields.tags")}
            autoFocus
            selectorRevision={selectorRevision}
            onEscape={handleClose}
          />
        </Box>
      </Popover>
    </Box>
  );
}
