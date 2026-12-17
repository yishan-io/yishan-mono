import { Box, ClickAwayListener, Popper, Typography } from "@mui/material";
import { FloatingSurface } from "@renderer/ui/common/FloatingSurface";
import { SearchInput } from "@renderer/ui/common/SearchInput";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ClearModelButton } from "./ClearModelButton";
import { ModelRow } from "./ModelRow";
import { type DefaultModel, groupModelPickerOptionsByProvider, type ModelPickerOption } from "./modelOptions";
import { DROPDOWN_HEIGHT_PX, MODEL_ROW_HEIGHT_PX } from "./modelPickerLayout";
import { ProviderColumn } from "./ProviderColumn";

type ModelMenuProps = {
  anchorEl: HTMLElement | null;
  open: boolean;
  options: ModelPickerOption[];
  selectedModelId: string | null;
  selectedProviderId: string;
  onClose: () => void;
  onProviderChange: (providerId: string) => void;
  onModelSelect: (option: ModelPickerOption) => void;
  clearSelectionLabel?: string;
  onClearSelection?: () => void;
  /** When set, renders a pinned "Add Provider" footer entry in the provider column. */
  onAddProvider?: () => void;
  /** Opt-in future-chat preference UI. */
  defaultModel?: DefaultModel;
  onSetDefaultModel?: (option: ModelPickerOption) => void;
  /** Shown under both columns, such as the chat's thinking level. */
  footer?: ReactNode;
};

const MODEL_COLUMN_WIDTH_PX = 280;
const MODEL_OVERSCAN_ROWS = 5;
const SEARCH_AREA_HEIGHT_PX = 40;
const MODEL_LIST_HEIGHT_PX = DROPDOWN_HEIGHT_PX - SEARCH_AREA_HEIGHT_PX;
const MAX_VISIBLE_MODEL_ROWS = 8;

/** Shared two-column popup model picker with provider navigation and search. */
export function ModelMenu({
  anchorEl,
  open,
  options,
  selectedModelId,
  selectedProviderId,
  onClose,
  onProviderChange,
  onModelSelect,
  clearSelectionLabel,
  onClearSelection,
  onAddProvider,
  defaultModel,
  onSetDefaultModel,
  footer,
}: ModelMenuProps) {
  const { t } = useTranslation();
  const defaultProviderId = defaultModel?.provider.trim().toLowerCase();
  const providerGroups = useMemo(() => groupModelPickerOptionsByProvider(options), [options]);
  const activeProviderGroup =
    providerGroups.find((group) => group.providerId === selectedProviderId) ?? providerGroups[0] ?? null;
  const activeProviderKey = activeProviderGroup?.providerId ?? selectedProviderId;
  const activeModels = activeProviderGroup?.models ?? [];
  const searchPlaceholder = useMemo(
    () => t("common.modelPicker.searchPlaceholder", { count: activeModels.length }),
    [activeModels.length, t],
  );
  const [searchQuery, setSearchQuery] = useState("");
  const filteredModels = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    if (!normalizedQuery) {
      return activeModels;
    }

    return activeModels.filter((model) => model.name.toLowerCase().includes(normalizedQuery));
  }, [activeModels, searchQuery]);
  const modelListRef = useRef<HTMLDivElement | null>(null);
  const previousProviderKeyRef = useRef(activeProviderKey);
  const [scrollTop, setScrollTop] = useState(0);
  const visibleItemCount = Math.ceil(MODEL_LIST_HEIGHT_PX / MODEL_ROW_HEIGHT_PX);
  const virtualizedStartIndex = Math.max(0, Math.floor(scrollTop / MODEL_ROW_HEIGHT_PX) - MODEL_OVERSCAN_ROWS);
  const virtualizedEndIndex = Math.min(
    filteredModels.length,
    virtualizedStartIndex + visibleItemCount + MODEL_OVERSCAN_ROWS * 2,
  );
  const virtualizedModels = filteredModels.slice(virtualizedStartIndex, virtualizedEndIndex);
  const virtualizedTotalHeightPx = filteredModels.length * MODEL_ROW_HEIGHT_PX;

  useEffect(() => {
    const providerChanged = previousProviderKeyRef.current !== activeProviderKey;
    previousProviderKeyRef.current = activeProviderKey;

    if (!open) {
      setSearchQuery("");
      setScrollTop(0);
      return;
    }

    if (providerChanged || modelListRef.current) {
      if (modelListRef.current) {
        modelListRef.current.scrollTop = 0;
      }
      setScrollTop(0);
    }
  }, [activeProviderKey, open]);

  // Escape closes the menu and nothing under it: it is caught before a dialog or the chat sees it, wherever
  // focus is, since opening the menu leaves focus on its trigger.
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
      focusTrigger(anchorEl);
    };
    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [anchorEl, onClose, open]);

  return (
    <Popper open={open} anchorEl={anchorEl} placement="bottom-start" sx={{ zIndex: 1300, mt: 0.5 }}>
      <ClickAwayListener
        onClickAway={(event) => {
          const clickTarget = event.target;
          if (anchorEl && clickTarget instanceof Node && anchorEl.contains(clickTarget)) {
            return;
          }
          onClose();
        }}
      >
        <FloatingSurface sx={{ overflow: "hidden" }}>
          <Box sx={{ display: "flex", height: DROPDOWN_HEIGHT_PX, maxWidth: "calc(100vw - 32px)" }}>
            <ProviderColumn
              providerGroups={providerGroups}
              activeProviderGroup={activeProviderGroup}
              onProviderChange={onProviderChange}
              onAddProvider={onAddProvider}
            />
            <Box sx={{ width: MODEL_COLUMN_WIDTH_PX, height: DROPDOWN_HEIGHT_PX, py: 0.5 }}>
              <Box sx={{ height: SEARCH_AREA_HEIGHT_PX, px: 1, pb: 0.5 }}>
                <SearchInput
                  value={searchQuery}
                  placeholder={searchPlaceholder}
                  ariaLabel={t("common.modelPicker.searchAriaLabel")}
                  sizeVariant="small"
                  onChange={(value) => {
                    if (modelListRef.current) {
                      modelListRef.current.scrollTop = 0;
                    }
                    setScrollTop(0);
                    setSearchQuery(value);
                  }}
                />
              </Box>
              {activeModels.length === 0 ? (
                <Typography variant="caption" sx={{ color: "text.secondary", display: "block", px: 1.5, py: 1 }}>
                  {t("common.modelPicker.noModels")}
                </Typography>
              ) : filteredModels.length === 0 ? (
                <Typography variant="caption" sx={{ color: "text.secondary", display: "block", px: 1.5, py: 1 }}>
                  {t("common.modelPicker.noMatchingModels")}
                </Typography>
              ) : filteredModels.length <= MAX_VISIBLE_MODEL_ROWS ? (
                <Box
                  component="ul"
                  aria-label={t("common.modelPicker.modelListLabel", {
                    provider: activeProviderGroup?.providerName ?? selectedProviderId,
                  })}
                  sx={{ m: 0, p: 0, listStyle: "none", height: MODEL_LIST_HEIGHT_PX, overflowY: "auto" }}
                >
                  {onClearSelection && clearSelectionLabel ? (
                    <Box component="li">
                      <ClearModelButton
                        label={clearSelectionLabel}
                        selected={selectedModelId === null}
                        onClick={onClearSelection}
                      />
                    </Box>
                  ) : null}
                  {filteredModels.map((option) => {
                    const isSelected = option.id === selectedModelId;

                    return (
                      <Box key={option.id} component="li">
                        <ModelRow
                          option={option}
                          selected={isSelected}
                          isDefault={defaultProviderId === option.providerId && defaultModel?.modelId === option.id}
                          onSelect={onModelSelect}
                          onSetDefault={onSetDefaultModel}
                        />
                      </Box>
                    );
                  })}
                </Box>
              ) : (
                <Box
                  ref={modelListRef}
                  sx={{ height: MODEL_LIST_HEIGHT_PX, overflowY: "auto", overflowX: "hidden" }}
                  onScroll={(event) => {
                    setScrollTop(event.currentTarget.scrollTop);
                  }}
                >
                  <Box
                    component="ul"
                    aria-label={t("common.modelPicker.modelListLabel", {
                      provider: activeProviderGroup?.providerName ?? selectedProviderId,
                    })}
                    sx={{
                      m: 0,
                      p: 0,
                      listStyle: "none",
                      height: `${virtualizedTotalHeightPx + (onClearSelection && clearSelectionLabel ? MODEL_ROW_HEIGHT_PX : 0)}px`,
                      position: "relative",
                    }}
                  >
                    {onClearSelection && clearSelectionLabel ? (
                      <Box component="li" sx={{ position: "absolute", top: 0, left: 0, right: 0 }}>
                        <ClearModelButton
                          label={clearSelectionLabel}
                          selected={selectedModelId === null}
                          onClick={onClearSelection}
                        />
                      </Box>
                    ) : null}
                    {virtualizedModels.map((option, index) => {
                      const isSelected = option.id === selectedModelId;
                      const virtualizedIndex = virtualizedStartIndex + index;
                      const offsetTop =
                        virtualizedIndex * MODEL_ROW_HEIGHT_PX +
                        (onClearSelection && clearSelectionLabel ? MODEL_ROW_HEIGHT_PX : 0);

                      return (
                        <Box
                          key={option.id}
                          component="li"
                          sx={{
                            position: "absolute",
                            top: 0,
                            left: 0,
                            right: 0,
                            transform: `translateY(${offsetTop}px)`,
                          }}
                        >
                          <ModelRow
                            option={option}
                            selected={isSelected}
                            isDefault={defaultProviderId === option.providerId && defaultModel?.modelId === option.id}
                            onSelect={onModelSelect}
                            onSetDefault={onSetDefaultModel}
                          />
                        </Box>
                      );
                    })}
                  </Box>
                </Box>
              )}
            </Box>
          </Box>
          {footer ? <Box sx={{ borderTop: 1, borderColor: "divider" }}>{footer}</Box> : null}
        </FloatingSurface>
      </ClickAwayListener>
    </Popper>
  );
}

/** Returns focus to the menu's trigger: a button, or the input inside a field-shaped trigger. */
function focusTrigger(anchorEl: HTMLElement | null) {
  const target = anchorEl?.matches("button, input") ? anchorEl : anchorEl?.querySelector<HTMLElement>("input, button");
  target?.focus();
}
