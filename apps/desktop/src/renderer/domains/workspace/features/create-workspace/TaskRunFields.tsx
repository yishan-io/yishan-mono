import { Box, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { ModelSelect } from "@renderer/domains/model";
import { useTranslation } from "react-i18next";
import { LuSparkles } from "react-icons/lu";
import { compactSelectSx } from "./compactSelectSx";
import type { TaskRunAgent } from "./useTaskRunAgents";

type Props = {
  prompt: string;
  onPromptChange: (prompt: string) => void;
  model: string;
  onModelChange: (model: string) => void;
  agents: TaskRunAgent[];
  agent: TaskRunAgent;
  onAgentChange: (agent: TaskRunAgent) => void;
  disabled: boolean;
};

const AGENT_LABEL_KEYS: Record<TaskRunAgent, string> = {
  ys: "workspace.create.taskAgentYishan",
  claude: "workspace.create.taskAgentClaude",
};

/**
 * The optional task run in the new workspace: what to do, which agent does it, and with which of that agent's
 * models (none picked means the agent's default). The Yishan agent runs it in a chat, Claude Code in a terminal.
 */
export function TaskRunFields({
  prompt,
  onPromptChange,
  model,
  onModelChange,
  agents,
  agent,
  onAgentChange,
  disabled,
}: Props) {
  const { t } = useTranslation();

  return (
    <Box>
      <Stack direction="row" sx={{ alignItems: "center", gap: 0.75, mb: 0.5 }}>
        <LuSparkles size={14} />
        <Typography variant="caption" color="textSecondary">
          {t("workspace.create.taskRun")}
        </Typography>
      </Stack>
      <Stack spacing={1.5}>
        <TextField
          fullWidth
          value={prompt}
          onChange={(event) => onPromptChange(event.target.value)}
          placeholder={t("workspace.create.taskPrompt")}
          disabled={disabled}
          multiline
          minRows={2}
          maxRows={4}
        />
        {agents.length > 1 ? (
          <TextField
            select
            fullWidth
            value={agent}
            onChange={(event) => onAgentChange(event.target.value as TaskRunAgent)}
            disabled={disabled}
            sx={compactSelectSx}
            slotProps={{ select: { SelectDisplayProps: { "aria-label": t("workspace.create.taskAgent") } } }}
          >
            {agents.map((option) => (
              <MenuItem key={option} value={option}>
                {t(AGENT_LABEL_KEYS[option])}
              </MenuItem>
            ))}
          </TextField>
        ) : null}
        <ModelSelect
          fullWidth
          agent={agent}
          value={model}
          emptyLabel={t("workspace.create.taskModel")}
          disabled={disabled}
          onChange={onModelChange}
          field={{ label: t("workspace.create.taskModelLabel"), sx: compactSelectSx }}
        />
      </Stack>
    </Box>
  );
}
