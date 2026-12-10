import { Monitor } from "lucide-react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";
import BadgedIcon from "@/views/icon/BadgedIcon";
import Icon, { type IconSize } from "@/views/icon/Icon";

type Props = {
  /** Online marks the icon with a dot in the primary color; offline dims it. Left out, the icon stands alone. */
  isOnline?: boolean;
  size?: IconSize;
};

/** A computer the phone connects to: a monitor. */
export default function ComputerIcon({ isOnline, size = "md" }: Props) {
  const tokens = useThemeTokens();
  return (
    <BadgedIcon badgeColor={isOnline ? tokens.colors.primary : undefined}>
      <Icon
        icon={Monitor}
        size={size}
        color={isOnline === false ? tokens.colors.textSecondary : tokens.colors.textPrimary}
      />
    </BadgedIcon>
  );
}
