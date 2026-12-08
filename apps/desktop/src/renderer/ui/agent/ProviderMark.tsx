import { Box, useTheme } from "@mui/material";
import { LuServer } from "react-icons/lu";
import { getPiProviderIcon, getPiProviderIconColor, getPiProviderVisual } from "./piProviderVisuals";

type Props = {
  providerId: string;
  size: number;
  /** A custom endpoint the user set up (LiteLLM, a company gateway): a server mark, whatever its id. */
  isCustom?: boolean;
};

/**
 * Renders one provider mark: the brand-color variant when the brand ships one
 * (both light and dark mode), otherwise the mono/react-icon mark with its
 * brand color (or the inherited text color). Color variants ignore `color`.
 */
export function ProviderMark({ providerId, size, isCustom }: Props) {
  const theme = useTheme();
  const isDarkMode = theme.palette.mode === "dark";
  const visual = isCustom ? undefined : getPiProviderVisual(providerId);
  const Icon = isCustom ? LuServer : (visual?.ColorIcon ?? getPiProviderIcon(providerId));
  const color = isCustom ? undefined : getPiProviderIconColor(providerId, isDarkMode);

  return (
    <Box
      sx={{
        width: size,
        height: size,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <Icon size={size} color={color} aria-hidden />
    </Box>
  );
}
