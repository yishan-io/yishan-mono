import { Box, TextField } from "@mui/material";
import { TagColorPicker } from "@renderer/ui/task/TagColorPicker";
import { TaskTagCheckbox } from "@renderer/ui/task/TaskTagCheckbox";
import { findTaskTag } from "@renderer/ui/task/taskTagColors";
import type { Tag } from "@shared/contracts/generated/daemon";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocalTaskTagCatalog } from "../../hooks/useLocalTaskCatalogs";
import { useLocalTaskMutation } from "../../hooks/useLocalTaskMutation";
import { updateLocalTaskTagColor } from "../../mutations/tagMutations";

const TAG_OPTION_HEIGHT = 36;

// The daemon enforces both limits.
const MAX_TAGS = 12;
const MAX_TAG_LENGTH = 32;

type TagOption = { id: string; name: string };

type Props = {
  /** The selected tags. */
  tags: TagOption[];
  disabled: boolean;
  onChange: (tagIds: string[]) => void;
  /** Creates and selects a tag; null when that failed. */
  onCreate: (name: string) => Promise<TagOption | null>;
};

/** Renders the plain search and selection list used by the anchored tag selector. */
export function TagSelector({ tags, disabled, onChange, onCreate }: Props) {
  const { t } = useTranslation();
  const { catalog: tagCatalog } = useLocalTaskTagCatalog();
  const { mutateAsync: updateTagColor } = useLocalTaskMutation(updateLocalTaskTagColor);
  const label = t("localTask.fields.tags");
  const inputId = useId();
  const listboxId = `${inputId}-listbox`;
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollListRef = useRef<HTMLDivElement>(null);
  const previousDisabledRef = useRef(disabled);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [colorAnchor, setColorAnchor] = useState<HTMLElement | null>(null);
  const [colorTag, setColorTag] = useState<TagOption | null>(null);
  const selectedIds = useMemo(() => tags.map((tag) => tag.id), [tags]);
  const candidateTags = useMemo(() => {
    const queryText = query.trim().toLocaleLowerCase();
    const uncatalogedTags = tags.filter((tag) => !tagCatalog.some((entry) => entry.id === tag.id));
    return [...tagCatalog, ...uncatalogedTags]
      .filter((tag) => tag.name.toLocaleLowerCase().includes(queryText))
      .sort((a, b) => Number(selectedIds.includes(b.id)) - Number(selectedIds.includes(a.id)));
  }, [query, selectedIds, tagCatalog, tags]);

  useEffect(() => {
    setActiveIndex((previousIndex) => {
      if (candidateTags.length === 0) return null;
      if (previousIndex === null) return null;
      return previousIndex >= candidateTags.length ? candidateTags.length - 1 : previousIndex;
    });
  }, [candidateTags]);

  const virtualizer = useVirtualizer({
    count: candidateTags.length,
    getScrollElement: () => scrollListRef.current,
    estimateSize: () => TAG_OPTION_HEIGHT,
    overscan: 5,
  });

  useEffect(() => {
    if (activeIndex === null) return;
    virtualizer.scrollToIndex(activeIndex, { align: "auto" });
  }, [activeIndex, virtualizer]);

  useEffect(() => {
    if (previousDisabledRef.current && !disabled) inputRef.current?.focus();
    previousDisabledRef.current = disabled;
  }, [disabled]);

  const commitToggle = useCallback(
    (id: string) => {
      if (disabled) return;
      onChange(selectedIds.includes(id) ? selectedIds.filter((selectedId) => selectedId !== id) : [...selectedIds, id]);
    },
    [disabled, onChange, selectedIds],
  );
  const createTag = useCallback(async () => {
    const name = query.trim().normalize("NFC");
    if (disabled || !canCreateTag(name, tags, tagCatalog)) return;
    const tag = await onCreate(name);
    if (!tag) return;
    setQuery("");
    setActiveIndex(null);
    setColorTag(tag);
    setColorAnchor(inputRef.current);
  }, [disabled, onCreate, query, tagCatalog, tags]);
  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (candidateTags.length === 0) return;
        setActiveIndex((previousIndex) => {
          const currentIndex = previousIndex ?? (event.key === "ArrowDown" ? -1 : 0);
          return event.key === "ArrowDown"
            ? (currentIndex + 1) % candidateTags.length
            : (currentIndex - 1 + candidateTags.length) % candidateTags.length;
        });
        return;
      }
      if (event.key !== "Enter" && event.key !== " ") return;
      if (activeIndex !== null && candidateTags[activeIndex]) {
        event.preventDefault();
        commitToggle(candidateTags[activeIndex].id);
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        void createTag();
      }
    },
    [activeIndex, candidateTags, commitToggle, createTag],
  );
  return (
    <>
      <Box
        sx={{ display: "flex", flexBasis: 0, flexDirection: "column", flexGrow: 1, minHeight: 0, overflow: "hidden" }}
      >
        <TextField
          autoFocus
          fullWidth
          id={inputId}
          inputRef={inputRef}
          placeholder={label}
          size="xs"
          sx={{ flexShrink: 0 }}
          value={query}
          slotProps={{
            htmlInput: {
              "aria-activedescendant": activeIndex === null ? undefined : `${listboxId}-option-${activeIndex}`,
              "aria-label": label,
              "aria-controls": listboxId,
              "aria-expanded": true,
              "aria-haspopup": "listbox",
            },
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(null);
          }}
          onKeyDown={handleKeyDown}
        />
        <Box
          ref={scrollListRef}
          data-local-task-tag-scroll-list="true"
          sx={{ flexBasis: 0, flexGrow: 1, minHeight: 0, mt: 1, overflowY: "auto" }}
        >
          <Box
            component="ul"
            aria-label={label}
            aria-multiselectable="true"
            id={listboxId}
            // biome-ignore lint/a11y/useSemanticElements: this is a multi-select ARIA listbox, not a native select.
            role="listbox"
            sx={{ height: virtualizer.getTotalSize(), listStyle: "none", m: 0, p: 0, position: "relative" }}
          >
            {virtualizer.getVirtualItems().map((virtualItem) => {
              const tag = candidateTags[virtualItem.index];
              if (!tag) return null;
              const color = tagCatalog.find((entry) => entry.id === tag.id)?.color;
              const isSelected = selectedIds.includes(tag.id);
              return (
                <Box
                  key={tag.id}
                  aria-selected={isSelected}
                  component="li"
                  data-local-task-tag-option
                  id={`${listboxId}-option-${virtualItem.index}`}
                  // biome-ignore lint/a11y/useSemanticElements: each list item is an ARIA option controlled by the search input.
                  role="option"
                  sx={(theme) => ({
                    "&:hover": disabled ? undefined : { bgcolor: theme.palette.action.hover },
                    alignItems: "center",
                    bgcolor: activeIndex === virtualItem.index ? theme.palette.action.hover : undefined,
                    cursor: disabled ? "default" : "pointer",
                    display: "flex",
                    height: virtualItem.size,
                    left: 0,
                    minHeight: TAG_OPTION_HEIGHT,
                    position: "absolute",
                    px: 0.5,
                    top: virtualItem.start,
                    width: "100%",
                  })}
                  onMouseDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    commitToggle(tag.id);
                  }}
                >
                  <TaskTagCheckbox compact selected={isSelected} />
                  <Box
                    component="span"
                    aria-hidden="true"
                    sx={(theme) => ({
                      bgcolor: color ?? theme.palette.text.disabled,
                      borderRadius: "50%",
                      height: 8,
                      width: 8,
                    })}
                  />
                  <Box component="span" sx={{ ml: 1 }}>
                    {tag.name}
                  </Box>
                </Box>
              );
            })}
          </Box>
        </Box>
      </Box>
      <TagColorPicker
        anchorEl={colorAnchor}
        disabled={disabled}
        tagCatalog={tagCatalog}
        tagId={colorTag?.id ?? null}
        tagName={colorTag?.name ?? null}
        onClose={() => {
          setColorAnchor(null);
          setColorTag(null);
        }}
        onTagColorChange={(id, color) => updateTagColor({ id, color })}
      />
    </>
  );
}

/** Whether a name fits the limits and is not the name of a listed or selected tag. */
function canCreateTag(name: string, tags: TagOption[], tagCatalog: Tag[]): boolean {
  if (!name || Array.from(name).length > MAX_TAG_LENGTH || tags.length >= MAX_TAGS) return false;
  if (findTaskTag(name, tagCatalog)) return false;
  return !tags.some((tag) => tag.name.toLowerCase() === name.toLowerCase());
}
