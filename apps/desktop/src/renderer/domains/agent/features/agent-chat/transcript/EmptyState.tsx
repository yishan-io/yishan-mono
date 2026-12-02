import { Box, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import yishanLogo from "../../../../../../assets/images/yishan-transparent.png";
import { AGENT_CHAT_TIP_KEYS, AGENT_CHAT_TIP_PREFIX_KEY } from "../chat/tipCatalog";

const EMPTY_MIN_HEIGHT = 320;

type Props = {
  showTip?: boolean;
};

/**
 * Centered empty-transcript panel: a faint ghost logo plus one randomly
 * chosen help tip. The parent only mounts this while the transcript is empty,
 * so each empty-state entry picks a fresh tip.
 */
export function EmptyState({ showTip }: Props) {
  const { t } = useTranslation();
  const [tipKey] = useState(() => AGENT_CHAT_TIP_KEYS[Math.floor(Math.random() * AGENT_CHAT_TIP_KEYS.length)]);

  return (
    <Box
      data-testid="agent-chat-empty-state"
      sx={{
        flex: 1,
        overflowY: "auto",
        overflowX: "hidden",
        px: 2,
        py: 1,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        minHeight: EMPTY_MIN_HEIGHT,
      }}
    >
      <Box
        component="img"
        src={yishanLogo}
        alt=""
        aria-hidden
        sx={{
          width: 192,
          height: 149,
          opacity: 0.1,
          filter: "grayscale(1)",
        }}
      />
      {showTip && tipKey ? (
        <Typography
          data-testid="agent-chat-empty-help"
          variant="caption"
          sx={{
            mt: 3,
            color: "text.secondary",
            textAlign: "center",
          }}
        >
          <Box component="span" sx={{ fontWeight: 600 }}>
            {t(AGENT_CHAT_TIP_PREFIX_KEY)}
          </Box>{" "}
          {t(tipKey)}
        </Typography>
      ) : null}
    </Box>
  );
}
