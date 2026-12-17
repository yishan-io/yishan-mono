import { Box, Button, type SxProps, type Theme } from "@mui/material";
import { type ReactNode, useState } from "react";
import { LuChevronDown } from "react-icons/lu";
import { ProviderMark } from "../ProviderMark";
import { ModelFieldTrigger } from "./ModelFieldTrigger";
import { ModelMenu } from "./ModelMenu";
import type { DefaultModel, ModelPickerOption } from "./modelOptions";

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
  defaultModel?: DefaultModel;
  onSetDefault?: (option: ModelPickerOption) => void;
  /** `field` shapes it as an outlined form field named by `fieldLabel`; the default is a compact text button. */
  variant?: "text" | "field";
  fieldLabel?: string;
  fieldSx?: SxProps<Theme>;
  /** Compact text trigger: the model name and this detail ("Opus · High"), without the provider. */
  detail?: string;
  /**
   * Shown under the menu's columns, given a way to close the menu. With a footer, picking a model keeps the menu
   * open, so the footer's choice can follow.
   */
  menuFooter?: (close: () => void) => ReactNode;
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
  variant = "text",
  fieldLabel,
  fieldSx,
  detail,
  menuFooter,
}: Props) {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [browsedProviderId, setBrowsedProviderId] = useState<string | null>(null);
  const providerId = options.some((option) => option.providerId === browsedProviderId)
    ? (browsedProviderId ?? "")
    : (selected?.providerId ?? "");
  const close = () => setAnchorEl(null);

  return (
    <>
      {variant === "field" ? (
        <ModelFieldTrigger
          selected={selected}
          label={label}
          ariaLabel={fieldLabel ?? label}
          sx={fieldSx}
          isOpen={Boolean(anchorEl)}
          disabled={disabled}
          onOpen={(anchor) => {
            setBrowsedProviderId(null);
            setAnchorEl(anchor);
          }}
        />
      ) : (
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
            // The compact trigger's hover fill gets room around the text; the negative margin keeps the text in line.
            ...(detail !== undefined ? { px: 0.75, py: 0.25, mx: -0.75, borderRadius: 1 } : { p: 0 }),
            fontSize: 12,
            lineHeight: 1.5,
            color: "text.secondary",
          }}
        >
          <Box
            component="span"
            sx={{ display: "inline-flex", alignItems: "center", overflow: "hidden", whiteSpace: "nowrap" }}
          >
            {selected && detail !== undefined ? (
              <>
                <Box component="span" sx={{ color: "text.primary", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {selected.name}
                </Box>
                {detail ? (
                  <Box component="span" sx={{ ml: 0.75, flexShrink: 0 }}>
                    · {detail}
                  </Box>
                ) : null}
              </>
            ) : selected ? (
              <>
                <ProviderMark providerId={selected.providerId} isCustom={selected.isCustomProvider} size={14} />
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
      )}
      <ModelMenu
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
          if (!menuFooter) close();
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
        footer={menuFooter?.(close)}
      />
    </>
  );
}
