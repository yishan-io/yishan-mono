import { Box, Button, Link, TextField } from "@mui/material";
import { openLink } from "@renderer/domains/browser";
import { TooltipIconButton } from "@renderer/ui/common/TooltipIconButton";
import { MetadataField } from "@renderer/ui/task/MetadataField";
import type { Task } from "@yishan-io/core/daemon/generated";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuPencil, LuPlus } from "react-icons/lu";
import { formatExternalUrl, isExternalUrl } from "../../externalUrl";
import { useLocalTaskMutation } from "../../hooks/useLocalTaskMutation";
import { useLocalTaskMutationState } from "../../hooks/useLocalTaskMutationState";
import { updateLocalTask } from "../../mutations/taskMutations";

type Props = { task: Task };

/** The issue a Local Task came from (Jira, Linear, GitHub): opens through openLink, editable in place. */
export function ExternalLinkField({ task }: Props) {
  const { t } = useTranslation();
  const { mutate: updateTask } = useLocalTaskMutation(updateLocalTask);
  const { isMutationLoading } = useLocalTaskMutationState();
  const [draft, setDraft] = useState<string | null>(null);
  const trimmed = draft?.trim() ?? "";
  const isInvalid = trimmed !== "" && !isExternalUrl(trimmed);

  const save = () => {
    if (draft === null || isInvalid) return;
    if (trimmed !== (task.externalUrl ?? "")) updateTask({ taskId: task.id, input: { externalUrl: trimmed } });
    setDraft(null);
  };

  return (
    <MetadataField label={t("localTask.fields.externalUrl")}>
      {draft !== null ? (
        <TextField
          autoFocus
          fullWidth
          size="small"
          value={draft}
          placeholder={t("localTask.externalUrl.placeholder")}
          error={isInvalid}
          helperText={isInvalid ? t("localTask.externalUrl.invalid") : t("localTask.externalUrl.clearHint")}
          slotProps={{ htmlInput: { "aria-label": t("localTask.fields.externalUrl") } }}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={save}
          onKeyDown={(event) => {
            if (event.key === "Enter") save();
            if (event.key === "Escape") setDraft(null);
          }}
        />
      ) : task.externalUrl ? (
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, minWidth: 0 }}>
          <Link
            component="button"
            type="button"
            variant="body2"
            title={task.externalUrl}
            onClick={() => void openLink({ url: task.externalUrl ?? "" })}
            sx={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textAlign: "left" }}
          >
            {formatExternalUrl(task.externalUrl)}
          </Link>
          <TooltipIconButton
            label={t("localTask.externalUrl.edit")}
            size="small"
            disabled={isMutationLoading}
            onClick={() => setDraft(task.externalUrl ?? "")}
          >
            <LuPencil size={14} />
          </TooltipIconButton>
        </Box>
      ) : (
        <Button
          size="small"
          color="inherit"
          startIcon={<LuPlus size={14} />}
          disabled={isMutationLoading}
          onClick={() => setDraft("")}
          sx={{ color: "text.secondary", px: 0.5, minWidth: 0 }}
        >
          {t("localTask.externalUrl.add")}
        </Button>
      )}
    </MetadataField>
  );
}
