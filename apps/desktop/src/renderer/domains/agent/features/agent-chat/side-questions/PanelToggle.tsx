import { Box, ButtonBase, Tooltip } from "@mui/material";
import { useTranslation } from "react-i18next";

type Props = {
  count: number;
  /** An answer arrived while the panel was closed. */
  hasNews: boolean;
  onOpen: () => void;
};

/** Opens the side question panel: faint "N side questions" at the top right of the chat, a dot for a new answer. */
export function PanelToggle({ count, hasNews, onOpen }: Props) {
  const { t } = useTranslation();
  const label = t(hasNews ? "agentChat.sideQuestions.openWithNews" : "agentChat.sideQuestions.open", { count });
  return (
    <Tooltip title={label}>
      <ButtonBase
        aria-label={label}
        onClick={onOpen}
        sx={{
          position: "absolute",
          top: 8,
          right: 20,
          zIndex: 1,
          gap: 0.75,
          px: 1,
          py: 0.25,
          borderRadius: 1,
          fontSize: 12,
          color: "text.secondary",
          bgcolor: "background.default",
          "&:hover": { color: "text.primary" },
        }}
      >
        {t("agentChat.sideQuestions.open", { count })}
        {hasNews ? (
          <Box
            data-testid="side-questions-news-dot"
            sx={{ width: 7, height: 7, borderRadius: "50%", bgcolor: "primary.main" }}
          />
        ) : null}
      </ButtonBase>
    </Tooltip>
  );
}
