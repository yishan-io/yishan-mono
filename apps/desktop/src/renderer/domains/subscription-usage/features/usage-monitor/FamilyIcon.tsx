import { Box } from "@mui/material";
import { AgentIcon } from "@renderer/ui/agent/AgentIcon";
import { ProviderMark } from "@renderer/ui/agent/ProviderMark";
import { getPiProviderIcon } from "@renderer/ui/agent/piProviderVisuals";
import { familyAgent } from "./usagePresentation";

const ICON_SIZE = 16;

type Props = {
  family: string;
  /** A palette color that replaces the brand color, such as `error.main`. */
  color?: string;
};

/** The mark of a family: its agent's icon for a subscription, the provider's mark for a pay-as-you-go account. */
export function FamilyIcon({ family, color }: Props) {
  const agent = familyAgent(family);
  if (agent) return <AgentIcon agentKind={agent} context="tabMenu" decorative />;
  if (!color) return <ProviderMark providerId={family} size={ICON_SIZE} />;
  const Icon = getPiProviderIcon(family);
  return (
    <Box sx={{ display: "inline-flex", flexShrink: 0, color }}>
      <Icon size={ICON_SIZE} aria-hidden />
    </Box>
  );
}
