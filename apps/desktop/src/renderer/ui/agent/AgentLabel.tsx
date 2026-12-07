import { Box, Typography } from "@mui/material";
import { isAgentKind } from "@yishan-io/core";
import { LuMessageCircle } from "react-icons/lu";
import { AgentIcon } from "./AgentIcon";

type Props = {
  /** The agent's kind: `ys` for the Yishan agent, or an external CLI agent such as `claude`. */
  agent: string;
  name: string;
};

/** An agent's icon followed by its name, on one line. The Yishan agent uses the chat icon its tabs use. */
export function AgentLabel({ agent, name }: Props) {
  return (
    <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 1, minWidth: 0 }}>
      {agent === "ys" ? (
        <Box component="span" aria-hidden="true" sx={{ display: "inline-flex", flexShrink: 0 }}>
          <LuMessageCircle size={16} />
        </Box>
      ) : isAgentKind(agent) ? (
        <AgentIcon agentKind={agent} context="settingsRow" decorative />
      ) : null}
      <Typography variant="body2" component="span" noWrap>
        {name}
      </Typography>
    </Box>
  );
}
