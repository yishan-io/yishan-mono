import { projectIconColor } from "@/theme/projectIconColor";
import { useThemeTokens } from "@/theme/useThemeTokens";
import Icon, { type IconSize } from "@/views/icon/Icon";
import { projectIconGlyph } from "@/views/icon/projectIconGlyphs";

/** The desktop draws project icons with a thinner line and a faint fill in their color. */
const PROJECT_ICON_STROKE = 1.5;
const PROJECT_ICON_FILL = 0.15;

type Props = { icon: string | undefined; color: string | undefined; size?: IconSize };

/** A project's or a local folder's icon in its color, as on the desktop. */
export default function ProjectIcon({ icon, color, size = "md" }: Props) {
  const tokens = useThemeTokens();
  return (
    <Icon
      icon={projectIconGlyph(icon)}
      size={size}
      color={projectIconColor(color, tokens)}
      strokeWidth={PROJECT_ICON_STROKE}
      fillOpacity={PROJECT_ICON_FILL}
    />
  );
}
