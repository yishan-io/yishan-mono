import { Box, Button } from "@mui/material";
import { ProviderMark } from "@renderer/ui/agent/ProviderMark";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronDown } from "react-icons/lu";
import {
  ModelPickerMenu,
  buildModelPickerOption,
  groupModelPickerOptionsByProvider,
  stripProviderPrefix,
} from "../select-model";

function buildMemoryModelOptions(
  models: Array<{ id: string; name: string }>,
  selectedModelId: string,
): ReturnType<typeof buildModelPickerOption>[] {
  const options = models.map((model) => {
    const baseOption = buildModelPickerOption({
      id: model.id,
      name: model.name,
    });

    return {
      ...baseOption,
      name: stripProviderPrefix(baseOption.name, baseOption.providerId, baseOption.providerName),
    };
  });

  if (selectedModelId && !options.some((option) => option.id === selectedModelId)) {
    const fallbackOption = buildModelPickerOption({
      id: selectedModelId,
      name: selectedModelId,
    });
    options.unshift({
      ...fallbackOption,
      name: stripProviderPrefix(fallbackOption.name, fallbackOption.providerId, fallbackOption.providerName),
    });
  }

  return options;
}

function getInitialSelectedProvider(
  selectedModelId: string,
  modelOptions: ReturnType<typeof buildMemoryModelOptions>,
): string {
  if (selectedModelId) {
    return modelOptions.find((option) => option.id === selectedModelId)?.providerId ?? "";
  }

  return groupModelPickerOptionsByProvider(modelOptions)[0]?.providerId ?? "";
}

type MemoryModelPickerProps = {
  models: Array<{ id: string; name: string }>;
  /** The configured model id; empty means the default model. */
  modelValue: string;
  disabled: boolean;
  onModelChange: (modelId: string) => void;
};

/** Trigger button plus provider/model menu for choosing the memory summarizer model. */
export function MemoryModelPicker({ models, modelValue, disabled, onModelChange }: MemoryModelPickerProps) {
  const { t } = useTranslation();
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [selectedProvider, setSelectedProvider] = useState("");
  const ignoreNextClickAwayRef = useRef(false);

  const modelOptions = useMemo(() => buildMemoryModelOptions(models, modelValue), [modelValue, models]);
  const providerGroups = useMemo(() => groupModelPickerOptionsByProvider(modelOptions), [modelOptions]);
  const selectedOption = useMemo(
    () => (modelValue ? (modelOptions.find((option) => option.id === modelValue) ?? null) : null),
    [modelOptions, modelValue],
  );
  const initialSelectedProvider = useMemo(
    () => getInitialSelectedProvider(modelValue, modelOptions),
    [modelOptions, modelValue],
  );
  const activeSelectedProvider = providerGroups.some((providerGroup) => providerGroup.providerId === selectedProvider)
    ? selectedProvider
    : initialSelectedProvider;
  const isMenuOpen = Boolean(menuAnchor);
  const selectedModelLabel = selectedOption ? `${selectedOption.providerName}/${selectedOption.name}` : null;

  const handleMenuClose = useCallback(() => {
    setMenuAnchor(null);
  }, []);

  const handleTriggerMouseDown = useCallback(() => {
    ignoreNextClickAwayRef.current = true;
  }, []);

  const handleTriggerClick = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      setSelectedProvider(initialSelectedProvider);

      if (isMenuOpen) {
        setMenuAnchor(null);
        return;
      }

      setMenuAnchor(event.currentTarget);
    },
    [initialSelectedProvider, isMenuOpen],
  );

  const handleModelSelect = useCallback(
    (option: { id: string; providerId: string }) => {
      onModelChange(option.id);
      setSelectedProvider(option.providerId);
      handleMenuClose();
    },
    [handleMenuClose, onModelChange],
  );

  const handleClearSelection = useCallback(() => {
    onModelChange("");
    handleMenuClose();
  }, [handleMenuClose, onModelChange]);

  useEffect(() => {
    if (!isMenuOpen) {
      ignoreNextClickAwayRef.current = false;
      return;
    }

    const resetIgnoreFlagTimeout = window.setTimeout(() => {
      ignoreNextClickAwayRef.current = false;
    }, 0);

    return () => {
      window.clearTimeout(resetIgnoreFlagTimeout);
    };
  }, [isMenuOpen]);

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
      <Button
        variant="text"
        size="small"
        onMouseDown={handleTriggerMouseDown}
        onClick={handleTriggerClick}
        disabled={disabled}
        title={selectedModelLabel ?? t("settings.memory.summarizer.model.defaultOption")}
        aria-label={selectedModelLabel ?? t("settings.memory.summarizer.model.defaultOption")}
        aria-haspopup="dialog"
        aria-expanded={isMenuOpen}
        endIcon={<LuChevronDown size={14} />}
        sx={{
          justifyContent: "flex-start",
          textTransform: "none",
          color: "text.secondary",
          px: 0,
          py: 0,
          fontSize: 12,
          lineHeight: 1.5,
        }}
      >
        <Box
          component="span"
          sx={{ display: "inline-flex", alignItems: "center", overflow: "hidden", whiteSpace: "nowrap" }}
        >
          {selectedOption ? (
            <>
              <ProviderMark providerId={selectedOption.providerId} size={14} />
              <Box component="span" sx={{ color: "text.secondary", ml: 0.5 }}>
                {selectedOption.providerName}
              </Box>
              <Box component="span" aria-hidden="true" sx={{ mx: 0.75, color: "text.disabled" }}>
                /
              </Box>
              <Box component="span" sx={{ color: "text.primary", overflow: "hidden", textOverflow: "ellipsis" }}>
                {selectedOption.name}
              </Box>
            </>
          ) : (
            t("settings.memory.summarizer.model.defaultOption")
          )}
        </Box>
      </Button>
      <ModelPickerMenu
        key={activeSelectedProvider || "no-provider"}
        anchorEl={menuAnchor}
        open={isMenuOpen}
        options={modelOptions}
        selectedModelId={selectedOption?.id ?? null}
        selectedProviderId={activeSelectedProvider}
        ignoreNextClickAwayRef={ignoreNextClickAwayRef}
        onClose={handleMenuClose}
        onProviderChange={setSelectedProvider}
        onModelSelect={handleModelSelect}
        clearSelectionLabel={t("settings.memory.summarizer.model.defaultOption")}
        onClearSelection={handleClearSelection}
      />
    </Box>
  );
}
