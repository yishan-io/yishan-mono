import { Badge, Button, Tooltip } from "@mui/material";
import { useTranslation } from "react-i18next";
import { LuMessageCircleQuestion } from "react-icons/lu";

type Props = {
  count: number;
  /** An answer arrived while the panel was closed. */
  hasNews: boolean;
  onOpen: () => void;
};

/** Opens the side question panel: their count at the top right of the chat, with a dot for a new answer. */
export function PanelToggle({ count, hasNews, onOpen }: Props) {
  const { t } = useTranslation();
  const label = t(hasNews ? "agentChat.sideQuestions.openWithNews" : "agentChat.sideQuestions.open", { count });
  return (
    <Badge
      variant="dot"
      color="primary"
      invisible={!hasNews}
      sx={{ position: "absolute", top: 8, right: 20, zIndex: 1 }}
    >
      <Tooltip title={label}>
        <Button
          size="small"
          variant="outlined"
          aria-label={label}
          startIcon={<LuMessageCircleQuestion size={14} />}
          onClick={onOpen}
          sx={{ minWidth: 0, bgcolor: "background.paper", "&:hover": { bgcolor: "background.paper" } }}
        >
          {count}
        </Button>
      </Tooltip>
    </Badge>
  );
}
