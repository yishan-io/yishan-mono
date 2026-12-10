import { Box, Typography } from "@mui/material";
import { TooltipIconButton } from "@renderer/ui/common/TooltipIconButton";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuCheck, LuCopy } from "react-icons/lu";

type Props = {
  command: string;
};

/** One shell command to run, with a button that copies it. */
export function CommandLine({ command }: Props) {
  const { t } = useTranslation();
  const [isCopied, setIsCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(command).catch(() => undefined);
    setIsCopied(true);
  };

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        pl: 1.25,
        pr: 0.5,
        py: 0.25,
        borderRadius: 1,
        bgcolor: "action.hover",
      }}
    >
      <Typography variant="mono" component="code" noWrap sx={{ flex: 1, minWidth: 0 }}>
        {command}
      </Typography>
      <TooltipIconButton
        size="xs"
        label={t(isCopied ? "onboarding.toolSetup.copied" : "onboarding.toolSetup.copy")}
        onClick={() => void copy()}
        onMouseLeave={() => setIsCopied(false)}
      >
        {isCopied ? <LuCheck size={14} /> : <LuCopy size={14} />}
      </TooltipIconButton>
    </Box>
  );
}
