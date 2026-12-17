import { Box, ButtonBase, Typography } from "@mui/material";
import { findThinkingLevelOption, type ThinkingLevelOption } from "@yishan-io/core/agentChat";
import { useTranslation } from "react-i18next";
import { thinkingLevelText } from "./ThinkingLevelControl";

type Props = {
  thinkingLevel: string;
  /** The current model's entries (see getThinkingLevelOptions). */
  options: ThinkingLevelOption[];
  onSelect: (level: string) => void;
};

/** One row of the model's thinking levels, for the foot of the model menu. */
export function ThinkingLevelChoices({ thinkingLevel, options, onSelect }: Props) {
  const { t } = useTranslation();
  const current = findThinkingLevelOption(options, thinkingLevel);

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1, px: 1.5, py: 1 }}>
      <Typography sx={{ fontSize: 12, color: "text.secondary", flexShrink: 0 }}>
        {t("agentChat.thinkingLevel.title")}
      </Typography>
      <Box
        role="radiogroup"
        aria-label={t("agentChat.thinkingLevel.options")}
        sx={{ display: "flex", flexWrap: "wrap", gap: 0.25 }}
      >
        {options.map((option) => {
          const isActive = option === current;
          return (
            <ButtonBase
              key={option.level}
              role="radio"
              aria-checked={isActive}
              onClick={() => onSelect(option.level)}
              sx={{
                height: 24,
                px: 1,
                borderRadius: 1,
                fontSize: 12,
                color: isActive ? "text.primary" : "text.secondary",
                fontWeight: isActive ? 500 : 400,
                bgcolor: isActive ? "action.selected" : "transparent",
                "&:hover": { bgcolor: isActive ? "action.selected" : "action.hover" },
              }}
            >
              {thinkingLevelText(t, option.label)}
            </ButtonBase>
          );
        })}
      </Box>
    </Box>
  );
}
