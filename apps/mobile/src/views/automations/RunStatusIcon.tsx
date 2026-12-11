import type { ReactNativeThemeTokens } from "@yishan-io/design-tokens/react-native";
import { CircleCheck, CircleMinus, CircleX, Clock, type LucideIcon, RefreshCw } from "lucide-react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";
import Icon from "@/views/icon/Icon";

type Look = { icon: LucideIcon; color: (tokens: ReactNativeThemeTokens) => string };

const PENDING: Look = { icon: Clock, color: (tokens) => tokens.colors.textSecondary };

/** The desktop's run icons, by run status. */
const LOOKS: Record<string, Look> = {
  succeeded: { icon: CircleCheck, color: (tokens) => tokens.colors.tag.green },
  failed: { icon: CircleX, color: (tokens) => tokens.colors.tag.red },
  running: { icon: RefreshCw, color: (tokens) => tokens.colors.tag.amber },
  skipped: { icon: CircleMinus, color: (tokens) => tokens.colors.textSecondary },
};

/** A run's status as an icon; the text beside it names the status. One this app does not know looks pending. */
export default function RunStatusIcon({ status }: { status: string }) {
  const tokens = useThemeTokens();
  const { icon, color } = LOOKS[status] ?? PENDING;
  return <Icon icon={icon} size="sm" color={color(tokens)} spin={status === "running"} />;
}
