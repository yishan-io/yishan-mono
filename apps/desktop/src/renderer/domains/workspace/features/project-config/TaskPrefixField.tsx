import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ensureProjectTaskPrefix } from "../../mutations/projectMutations";
import { copyProjectTaskPrefix } from "./copyTaskPrefix";

type Props = {
  projectId: string;
  taskPrefix: string | null;
  disabled: boolean;
};

/** Shows the project's task prefix, and generates or copies it. */
export function TaskPrefixField({ projectId, taskPrefix, disabled }: Props) {
  const { t } = useTranslation();
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async () => {
    setIsGenerating(true);
    setError(null);
    try {
      await ensureProjectTaskPrefix(projectId);
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = async () => {
    setError(null);
    try {
      await copyProjectTaskPrefix(projectId);
    } catch (cause) {
      setError(getErrorMessage(cause));
    }
  };

  return (
    <Box>
      <Typography variant="body2" sx={{ color: "text.secondary", mb: 1 }}>
        {t("project.config.taskPrefix")}
      </Typography>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <Typography variant="body2" sx={{ color: taskPrefix ? "text.primary" : "text.disabled", flex: 1 }}>
          {taskPrefix ?? t("project.config.taskPrefixMissing")}
        </Typography>
        {taskPrefix ? (
          <Button
            aria-label={t("project.config.copyTaskPrefix")}
            disabled={disabled}
            onClick={() => void handleCopy()}
            size="small"
          >
            {t("project.config.copy")}
          </Button>
        ) : (
          <Button
            disabled={disabled || isGenerating}
            onClick={() => void handleGenerate()}
            size="small"
            variant="outlined"
          >
            {isGenerating ? t("project.config.generating") : t("project.config.generateTaskPrefix")}
          </Button>
        )}
      </Stack>
      {error ? (
        <Alert role="alert" severity="error" sx={{ mt: 1 }}>
          {error}
        </Alert>
      ) : null}
    </Box>
  );
}
