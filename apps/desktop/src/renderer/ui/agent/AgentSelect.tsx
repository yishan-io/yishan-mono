import { MenuItem, TextField } from "@mui/material";
import { useTranslation } from "react-i18next";
import { AgentLabel } from "./AgentLabel";

type Props<Agent extends string> = {
  agents: readonly Agent[];
  value: Agent;
  onChange: (agent: Agent) => void;
  disabled?: boolean;
  /** `labelId` from `FormField`, so the field's label names the select. */
  labelId?: string;
  /** Names the select when no visible label does. */
  ariaLabel?: string;
};

/** Picks which agent runs something; each option shows the agent's icon and name. */
export function AgentSelect<Agent extends string>({
  agents,
  value,
  onChange,
  disabled,
  labelId,
  ariaLabel,
}: Props<Agent>) {
  const { t } = useTranslation();
  const getName = (agent: string) => t(`common.agents.${agent}`);

  return (
    <TextField
      select
      fullWidth
      disabled={disabled}
      value={value}
      onChange={(event) => onChange(event.target.value as Agent)}
      slotProps={{
        select: {
          labelId,
          SelectDisplayProps: ariaLabel ? { "aria-label": ariaLabel } : undefined,
          renderValue: (selected) => <AgentLabel agent={String(selected)} name={getName(String(selected))} />,
        },
      }}
    >
      {agents.map((agent) => (
        <MenuItem key={agent} value={agent}>
          <AgentLabel agent={agent} name={getName(agent)} />
        </MenuItem>
      ))}
    </TextField>
  );
}
