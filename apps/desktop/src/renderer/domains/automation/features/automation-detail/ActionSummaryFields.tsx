import { Typography } from "@mui/material";
import { ModelLabel } from "@renderer/domains/model";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import type { AutomationAction } from "@yishan-io/core/daemon/generated";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { isAutomationAgent } from "../../schedule/scheduleRules";
import { describeAction } from "../../triggers/triggerDisplay";
import { FieldRow } from "./FieldRow";

type Props = { action: AutomationAction };

const textSx = { color: "text.secondary", whiteSpace: "pre-wrap", wordBreak: "break-word" } as const;

/** One field of the action: a label and its text, or nothing when the text is empty. */
function TextRow({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  if (!children) return null;
  return (
    <FieldRow label={label}>
      <Typography variant="body2" sx={mono ? { fontFamily: MONO_FONT_FAMILY } : textSx}>
        {children}
      </Typography>
    </FieldRow>
  );
}

/** The model the agent runs with its provider's icon, or nothing when it runs its default model. */
function ModelRow({ label, agentKind, model }: { label: string; agentKind?: string; model?: string | null }) {
  if (!model) return null;
  return (
    <FieldRow label={label}>
      <ModelLabel modelId={model} agent={agentKind && isAutomationAgent(agentKind) ? agentKind : undefined} />
    </FieldRow>
  );
}

/** The action of an automation, read-only: its kind and the settings of that kind. */
export function ActionSummaryFields({ action }: Props) {
  const { t } = useTranslation();
  const { agentRun, delegate } = action;
  const agentName = (kind: string | undefined) => (kind ? t(`common.agents.${kind}`, { defaultValue: kind }) : "");
  const field = (key: string) => t(`automation.detail.fields.${key}`);

  return (
    <>
      <FieldRow label={field("action")}>
        <Typography variant="body2">{describeAction(action, t)}</Typography>
      </FieldRow>
      {agentRun ? <ModelRow label={field("model")} agentKind={agentRun.agentKind} model={agentRun.model} /> : null}
      {agentRun ? (
        <TextRow label={field("command")} mono>
          {agentRun.command}
        </TextRow>
      ) : null}
      {agentRun ? <TextRow label={field("prompt")}>{agentRun.prompt}</TextRow> : null}
      {delegate ? (
        <>
          <TextRow label={field("agent")}>{agentName(delegate.agentKind)}</TextRow>
          <ModelRow label={field("model")} agentKind={delegate.agentKind} model={delegate.model} />
          <TextRow label={field("sourceBranch")}>{delegate.sourceBranch}</TextRow>
          <TextRow label={field("prompt")}>{delegate.prompt}</TextRow>
        </>
      ) : null}
    </>
  );
}
