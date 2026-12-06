import { Alert, Box, Typography } from "@mui/material";
import { MarkdownPreview } from "@renderer/domains/files";
import { useQueryScope } from "@renderer/domains/session";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { ContentDialog } from "@renderer/ui/common/ContentDialog";
import type { SkillInfo } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { PiFlowArrowBold } from "react-icons/pi";
import { customizeQueries } from "../../queries/customizeQueries";

type SkillDetailDialogProps = {
  skill: SkillInfo;
  onClose: () => void;
};

export function SkillDetailDialog({ skill, onClose }: SkillDetailDialogProps) {
  const { t } = useTranslation();
  const { data: detail, error } = useQuery(customizeQueries.skillDetail(useQueryScope(), skill.name));
  const readme = detail?.files["SKILL.md"] ?? "";

  return (
    <ContentDialog open title={skill.name} icon={<PiFlowArrowBold size={16} />} fillHeight onClose={onClose}>
      {error ? <Alert severity="error">{getErrorMessage(error)}</Alert> : null}
      {detail ? (
        <Box sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: 2 }}>
          <Typography variant="body2" color="textSecondary">
            {skill.description}
          </Typography>

          {detail.path ? (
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
              <Typography variant="body2" sx={{ wordBreak: "break-all" }}>
                {detail.path}
              </Typography>
            </Box>
          ) : null}

          {readme ? (
            <Box sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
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
                  flex: 1,
                  minHeight: 0,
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
      ) : error ? null : (
        <CenteredSpinner />
      )}
    </ContentDialog>
  );
}
