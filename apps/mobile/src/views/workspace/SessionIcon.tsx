import { LoaderCircle, MessageCircle, SquareTerminal } from "lucide-react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";
import BadgedIcon from "@/views/icon/BadgedIcon";
import ClaudeMark from "@/views/icon/ClaudeMark";
import Icon from "@/views/icon/Icon";
import type { SessionKind, SessionStatus } from "@/workspaces/workspaceSessions";

type Props = { kind: SessionKind; status: SessionStatus };

/**
 * A tab's icon, as on the desktop tab strip: a chat bubble for ys, Claude's mark for Claude Code, a terminal for a
 * shell. A spinner takes its place while the agent works, and an amber dot marks a session that waits for the user.
 */
export default function SessionIcon({ kind, status }: Props) {
  const tokens = useThemeTokens();
  if (status === "working") {
    return <Icon icon={LoaderCircle} color={tokens.colors.tag.blue} spin />;
  }
  const color = status === "exited" ? tokens.colors.textSecondary : tokens.colors.textPrimary;
  return (
    <BadgedIcon badgeColor={status === "waiting" ? tokens.colors.tag.amber : undefined}>
      {kind === "claude" ? (
        <ClaudeMark />
      ) : (
        <Icon icon={kind === "ys" ? MessageCircle : SquareTerminal} color={color} />
      )}
    </BadgedIcon>
  );
}
