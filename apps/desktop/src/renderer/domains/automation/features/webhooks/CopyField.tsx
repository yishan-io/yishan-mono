import { Box, Typography } from "@mui/material";
import { copyToClipboard } from "@renderer/platform/clipboard";
import { TooltipIconButton } from "@renderer/ui/common/TooltipIconButton";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuCheck, LuCopy } from "react-icons/lu";

type Props = {
  label: string;
  value: string;
  /** One line under the value. */
  help?: string;
};

/** A labelled value to copy, such as a URL, a secret or a command; long lines wrap so all of it can be read. */
export function CopyField({ label, value, help }: Props) {
  const { t } = useTranslation();
  const [isCopied, setIsCopied] = useState(false);
  const copy = async () => {
    await copyToClipboard(value);
    setIsCopied(true);
  };

  return (
    <Box>
      <Typography variant="caption" color="textSecondary">
        {label}
      </Typography>
      <Box
        sx={{
          display: "flex",
          alignItems: "flex-start",
          gap: 1,
          mt: 0.5,
          pl: 1.25,
          pr: 0.5,
          py: 0.5,
          borderRadius: 1,
          bgcolor: "action.hover",
        }}
      >
        <Typography
          variant="mono"
          component="code"
          sx={{ flex: 1, minWidth: 0, whiteSpace: "pre-wrap", wordBreak: "break-all", alignSelf: "center" }}
        >
          {value}
        </Typography>
        <TooltipIconButton
          size="xs"
          label={t(isCopied ? "settings.eventSources.copied" : "settings.eventSources.copy", { name: label })}
          onClick={() => void copy()}
          onMouseLeave={() => setIsCopied(false)}
        >
          {isCopied ? <LuCheck size={14} /> : <LuCopy size={14} />}
        </TooltipIconButton>
      </Box>
      {help ? (
        <Typography variant="caption" color="textSecondary">
          {help}
        </Typography>
      ) : null}
    </Box>
  );
}
