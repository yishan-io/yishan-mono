import { Alert, Box, Dialog, DialogContent, DialogTitle, IconButton, Typography } from "@mui/material";
import { MarkdownPreview } from "@renderer/domains/files";
import { call } from "@renderer/rpc";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import type { SkillDetail, SkillInfo } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { PiFlowArrowBold, PiXBold } from "react-icons/pi";

const DIALOG_SIZE = { xs: "100%", sm: 800 };

type SkillDetailDialogProps = {
  skill: SkillInfo;
  onClose: () => void;
};

export function SkillDetailDialog({ skill, onClose }: SkillDetailDialogProps) {
  const { t } = useTranslation();
  const [detail, setDetail] = useState<SkillDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    call("skill.detail", { name: skill.name })
      .then((result) => {
        if (!cancelled) {
          setDetail(result);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(getErrorMessage(error));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [skill.name]);

  const readme = detail?.files["SKILL.md"] ?? "";

  return (
    <Dialog open onClose={onClose} maxWidth={false} fullWidth sx={{ "& .MuiDialog-paper": { maxWidth: DIALOG_SIZE } }}>
      <DialogTitle sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
        <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
          <PiFlowArrowBold size={16} />
          <Box component="span">{skill.name}</Box>
        </Box>
        <IconButton onClick={onClose} aria-label={t("settings.back")}>
          <PiXBold size={16} />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        {loadError ? <Alert severity="error">{loadError}</Alert> : null}
        {detail ? (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <Typography
              variant="body2"
              sx={{
                color: "text.secondary",
              }}
            >
              {skill.description}
            </Typography>

            {detail.source ? (
              <Box>
                <Typography
                  variant="caption"
                  sx={{
                    color: "text.secondary",
                    display: "block",
                  }}
                >
                  {t("settings.skills.sourceLabel")}
                </Typography>
                <Typography variant="body2">{detail.source}</Typography>
              </Box>
            ) : null}

            {readme ? (
              <Box>
                <Typography
                  variant="caption"
                  sx={{
                    color: "text.secondary",
                    display: "block",
                    mb: 1,
                  }}
                >
                  {t("settings.skills.instruction")}
                </Typography>
                <Box
                  sx={{
                    height: "calc(100vh - 350px)",
                    display: "flex",
                    flexDirection: "column",
                    overflow: "hidden",
                  }}
                >
                  <MarkdownPreview content={readme} />
                </Box>
              </Box>
            ) : null}
          </Box>
        ) : loadError ? null : (
          <CenteredSpinner />
        )}
      </DialogContent>
    </Dialog>
  );
}
