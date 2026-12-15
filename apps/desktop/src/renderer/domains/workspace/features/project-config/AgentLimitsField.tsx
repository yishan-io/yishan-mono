import { Box, Button } from "@mui/material";
import { agentLimitsPath } from "@renderer/app/contracts/agentLimits";
import { FormField } from "@renderer/ui/common/FormField";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

type Props = {
  projectId: string;
  /** Closes the dialog before settings open. */
  onLeave: () => void;
};

/** Opens the project's write and network limits in Settings, where they are kept. */
export function AgentLimitsField({ projectId, onLeave }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <FormField label={t("project.config.agentLimits")} help={t("project.config.agentLimitsHint")}>
      <Box>
        <Button
          size="small"
          variant="outlined"
          onClick={() => {
            onLeave();
            navigate(agentLimitsPath(projectId));
          }}
        >
          {t("project.config.openAgentLimits")}
        </Button>
      </Box>
    </FormField>
  );
}
