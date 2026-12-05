import { Alert, Box } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import type { AgentRoleDefinition, AgentRoleInfo } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuBadgeCheck, LuUser } from "react-icons/lu";
import { customizeQueries } from "../../queries/customizeQueries";
import { type AgentFieldValues, AgentFields, FRONTMATTER_FIELDS, FRONTMATTER_KEYS } from "./AgentFields";
import {
  type AgentFrontmatterChanges,
  applyFrontmatterMetadata,
  replaceAgentBody,
  splitAgentBody,
} from "./agentDefinitionFrontmatter";

type EditAgentDialogProps = {
  agent: AgentRoleInfo;
  onClose: () => void;
  onChanged: (messageKey: string) => void;
};

/**
 * Edits one role: its frontmatter as fields, and the prompt below it as text. Saving a built-in role
 * writes the user's version of it, which "Restore" removes again.
 */
export function EditAgentDialog({ agent, onClose, onChanged }: EditAgentDialogProps) {
  const { t } = useTranslation();
  const { data: detail, error: loadError } = useQuery(customizeQueries.roleDetail(useQueryScope(), agent.name));
  const isBuiltin = agent.source === "builtin";
  const [edits, setEdits] = useState<Partial<AgentFieldValues>>({});
  const [isConfirmingOverwrite, setIsConfirmingOverwrite] = useState(false);
  const save = useMutation({
    networkMode: "always",
    mutationFn: async (original: AgentRoleDefinition) => {
      await daemonClient.call("agentSession.saveRole", {
        name: agent.name,
        content: applyEdits(original, edits),
        expectedOriginalContent: original.content,
      });
    },
    onSuccess: () => {
      onChanged("settings.customize.agents.messages.updated");
      onClose();
    },
  });
  const error = loadError ?? save.error;

  return (
    <FormDialog
      open
      title={
        <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
          {isBuiltin ? <LuBadgeCheck size={16} /> : <LuUser size={16} />}
          <Box component="span">{agent.name}</Box>
        </Box>
      }
      error={error ? getErrorMessage(error) : null}
      submitLabel={t("common.actions.save")}
      canSubmit={Boolean(detail)}
      busy={save.isPending}
      maxWidth="md"
      onSubmit={() => {
        if (isBuiltin) {
          setIsConfirmingOverwrite(true);
        } else if (detail) {
          save.mutate(detail);
        }
      }}
      onClose={onClose}
    >
      {detail ? (
        <>
          {isBuiltin ? <Alert severity="info">{t("settings.customize.agents.dialogs.edit.officialHint")}</Alert> : null}
          {detail.problem ? <Alert severity="warning">{detail.problem}</Alert> : null}
          <AgentFields
            values={{ ...toFieldValues(detail), ...edits }}
            onChange={(change) => setEdits((current) => ({ ...current, ...change }))}
          />
        </>
      ) : loadError ? null : (
        <CenteredSpinner />
      )}
      <ConfirmDialog
        open={isConfirmingOverwrite}
        title={t("settings.customize.agents.dialogs.overwrite.title")}
        description={t("settings.customize.agents.dialogs.overwrite.description", { name: agent.name })}
        confirmLabel={t("settings.customize.agents.dialogs.overwrite.confirm")}
        confirmColor="warning"
        onCancel={() => setIsConfirmingOverwrite(false)}
        onConfirm={() => {
          setIsConfirmingOverwrite(false);
          if (detail) save.mutate(detail);
        }}
      />
    </FormDialog>
  );
}

function toFieldValues(detail: AgentRoleDefinition): AgentFieldValues {
  const { description, model, thinking, access, tools = [], content } = detail;
  return {
    description,
    model,
    thinking,
    access,
    maxTurns: detail.maxTurns ? String(detail.maxTurns) : "",
    timeoutSeconds: detail.timeoutSeconds ? String(detail.timeoutSeconds) : "",
    tools,
    body: splitAgentBody(content),
  };
}

/** The role file with the edited fields; lines of fields that did not change stay as they were. */
function applyEdits(original: AgentRoleDefinition, edits: Partial<AgentFieldValues>): string {
  const changes: AgentFrontmatterChanges = {};
  const fields = toFieldValues(original);
  for (const field of FRONTMATTER_FIELDS) {
    const value = edits[field];
    if (value !== undefined && value.trim() !== fields[field]) changes[FRONTMATTER_KEYS[field]] = value;
  }

  // The order counts: it is the order in the file.
  const tools = fields.tools;
  if (edits.tools && edits.tools.join("\n") !== tools.join("\n")) changes.tools = edits.tools;

  const content =
    Object.keys(changes).length > 0 ? applyFrontmatterMetadata(original.content, changes) : original.content;
  return edits.body !== undefined && edits.body !== splitAgentBody(original.content)
    ? replaceAgentBody(content, edits.body)
    : content;
}
