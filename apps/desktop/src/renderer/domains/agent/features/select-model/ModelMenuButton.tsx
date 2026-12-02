import { Box, Button } from "@mui/material";
import { ProviderMark } from "@renderer/ui/agent/ProviderMark";
import { useState } from "react";
import { LuChevronDown } from "react-icons/lu";
import type { ModelPickerOption } from "../../providers/modelPicker";
import type { AgentDefaultModel } from "../../state/agentSettingsStore";
import { ModelPickerMenu } from "./ModelPickerMenu";

type Props = {
  options: ModelPickerOption[];
  selected: ModelPickerOption | null;
  /** Names the current choice; also shown when no listed model is selected. */
  label: string;
  disabled?: boolean;
  fullWidth?: boolean;
  onSelect: (option: ModelPickerOption) => void;
  /** Adds an entry that clears the choice. */
  clear?: { label: string; onClear: () => void };
  /** Opens the provider add flow after the menu closes. */
  onAddProvider?: () => void;
  defaultModel?: AgentDefaultModel;
  onSetDefault?: (option: ModelPickerOption) => void;
};

const BUTTON_MAX_WIDTH = "min(48ch, calc(100vw - 120px))";

/** Button showing the chosen provider and model; opens the model menu. */
export function ModelMenuButton({
  options,
  selected,
  label,
  disabled,
  fullWidth,
  onSelect,
  clear,
  onAddProvider,
  defaultModel,
  onSetDefault,
}: Props) {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [browsedProviderId, setBrowsedProviderId] = useState<string | null>(null);
  const providerId = options.some((option) => option.providerId === browsedProviderId)
    ? (browsedProviderId ?? "")
    : (selected?.providerId ?? "");
  const close = () => setAnchorEl(null);

  return (
    <>
      <Button
        variant="text"
        size="small"
        fullWidth={fullWidth}
        disabled={disabled}
        title={label}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={Boolean(anchorEl)}
        endIcon={<LuChevronDown size={14} />}
        onClick={(event) => {
          setBrowsedProviderId(null);
          setAnchorEl(anchorEl ? null : event.currentTarget);
        }}
        sx={{
          justifyContent: "flex-start",
          maxWidth: fullWidth ? undefined : BUTTON_MAX_WIDTH,
          minWidth: 0,
          p: 0,
          fontSize: 12,
          lineHeight: 1.5,
          color: "text.secondary",
        }}
      >
        <Box
          component="span"
          sx={{ display: "inline-flex", alignItems: "center", overflow: "hidden", whiteSpace: "nowrap" }}
        >
          {selected ? (
            <>
              <ProviderMark providerId={selected.providerId} size={14} />
              <Box component="span" sx={{ ml: 0.5 }}>
                {selected.providerName}
              </Box>
              <Box component="span" aria-hidden="true" sx={{ mx: 0.75, color: "text.disabled" }}>
                /
              </Box>
              <Box component="span" sx={{ color: "text.primary", overflow: "hidden", textOverflow: "ellipsis" }}>
                {selected.name}
              </Box>
            </>
          ) : (
            label
          )}
        </Box>
      </Button>
      <ModelPickerMenu
        key={providerId || "no-provider"}
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        options={options}
        selectedModelId={selected?.id ?? null}
        selectedProviderId={providerId}
        onClose={close}
        onProviderChange={setBrowsedProviderId}
        onModelSelect={(option) => {
          onSelect(option);
          close();
        }}
        clearSelectionLabel={clear?.label}
        onClearSelection={
          clear
            ? () => {
                clear.onClear();
                close();
              }
            : undefined
        }
        onAddProvider={
          onAddProvider
            ? () => {
                close();
                onAddProvider();
              }
            : undefined
        }
        defaultModel={defaultModel}
        onSetDefaultModel={onSetDefault}
      />
    </>
  );
}
