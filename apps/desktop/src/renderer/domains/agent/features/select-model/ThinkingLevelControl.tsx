import { Box, Button, Menu, MenuItem } from "@mui/material";
import { MenuCheck } from "@renderer/ui/common/MenuCheck";
import {
  findThinkingLevelOption,
  THINKING_LEVELS,
  type ThinkingLevel,
  type ThinkingLevelOption,
} from "@yishan-io/core/agentChat";
import type { TFunction } from "i18next";
import { type MouseEvent, useState } from "react";
import { useTranslation } from "react-i18next";

type ThinkingLevelControlProps = {
  thinkingLevel: string;
  /** Called with the chosen entry's canonical level. */
  onSelect: (level: string) => void;
  /** The current model's entries (see getThinkingLevelOptions); every level when absent. */
  options?: ThinkingLevelOption[];
};

const ALL_OPTIONS: ThinkingLevelOption[] = THINKING_LEVELS.map((level) => ({ level, label: level, levels: [level] }));

const ACTIVE_BAR_COUNTS: Record<string, number> = {
  off: 0,
  minimal: 1,
  low: 2,
  medium: 3,
  high: 4,
  xhigh: 5,
  max: 6,
};

const BAR_HEIGHTS = [4, 6, 8, 10, 12, 14];

function normalizeThinkingLevel(thinkingLevel: string): string {
  return Object.hasOwn(ACTIVE_BAR_COUNTS, thinkingLevel) ? thinkingLevel : "off";
}

/** Locale key that names a thinking level; an unknown level counts as off. */
export function thinkingLevelLabelKey(thinkingLevel: string) {
  return `agentChat.thinkingLevel.levels.${normalizeThinkingLevel(thinkingLevel)}`;
}

/** Text for a level label: a canonical name is translated, a provider's own name is shown as is. */
export function thinkingLevelText(t: TFunction, label: string): string {
  return THINKING_LEVELS.includes(label as ThinkingLevel) ? t(thinkingLevelLabelKey(label)) : label;
}

/**
 * Displays the current thinking level as ascending bars and opens a menu to
 * pick a level directly. The menu lists only the model's entries, under the
 * provider's names; the current level shows as the entry that holds it.
 */
export function ThinkingLevelControl({ thinkingLevel, onSelect, options }: ThinkingLevelControlProps) {
  const { t } = useTranslation();
  const normalizedThinkingLevel = normalizeThinkingLevel(thinkingLevel);
  const activeBarCount = ACTIVE_BAR_COUNTS[normalizedThinkingLevel] ?? 0;
  const menuOptions = options ?? ALL_OPTIONS;
  const currentOption = findThinkingLevelOption(menuOptions, normalizedThinkingLevel);
  const thinkingLevelLabel = thinkingLevelText(t, currentOption?.label ?? normalizedThinkingLevel);
  const accessibleLabel = t("agentChat.thinkingLevel.current", { level: thinkingLevelLabel });
  const supportedLabel =
    options && options.length > 0
      ? `\n${t("agentChat.thinkingLevel.supported", {
          levels: options.map((option) => thinkingLevelText(t, option.label)).join(", "),
        })}`
      : "";
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);

  const handleOpenMenu = (event: MouseEvent<HTMLElement>) => {
    setMenuAnchor(event.currentTarget);
  };
  const handleCloseMenu = () => {
    setMenuAnchor(null);
  };
  const handleSelectLevel = (level: ThinkingLevel) => {
    handleCloseMenu();
    onSelect(level);
  };

  return (
    <>
      <Button
        variant="text"
        size="small"
        aria-label={accessibleLabel}
        aria-haspopup="menu"
        title={`${accessibleLabel}${supportedLabel}`}
        onClick={handleOpenMenu}
        sx={{
          minWidth: 24,
          minHeight: 24,
          px: 0,
          py: 0,
          color: normalizedThinkingLevel === "off" ? "text.disabled" : "text.secondary",
        }}
      >
        <Box aria-hidden="true" sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
          <Box sx={{ display: "flex", alignItems: "flex-end", gap: 0.25, height: 12 }}>
            {BAR_HEIGHTS.map((barHeight, barIndex) => {
              const isActive = barIndex < activeBarCount;

              return (
                <Box
                  key={barHeight}
                  component="span"
                  data-testid={`thinking-level-bar-${barIndex + 1}`}
                  data-active={isActive}
                  sx={{
                    width: 2,
                    height: barHeight,
                    borderRadius: 0.5,
                    bgcolor: isActive ? "text.secondary" : "action.disabledBackground",
                  }}
                />
              );
            })}
          </Box>
          <Box component="span" sx={{ fontSize: 12, lineHeight: 1.5 }}>
            {thinkingLevelLabel}
          </Box>
        </Box>
      </Button>
      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={handleCloseMenu}
        aria-label={t("agentChat.thinkingLevel.options")}
      >
        {menuOptions.map((option) => {
          const isActive = option === currentOption;

          return (
            <MenuItem
              key={option.level}
              selected={isActive}
              role="menuitemradio"
              aria-checked={isActive}
              onClick={() => {
                handleSelectLevel(option.level);
              }}
            >
              <MenuCheck checked={isActive} />
              {thinkingLevelText(t, option.label)}
            </MenuItem>
          );
        })}
      </Menu>
    </>
  );
}
