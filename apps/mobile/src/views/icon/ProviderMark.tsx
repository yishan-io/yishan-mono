import { Cloud, Server } from "lucide-react-native";
import { SvgXml } from "react-native-svg";

import { providerMarkColor } from "@/theme/providerMarkColor";
import { useThemeTokens } from "@/theme/useThemeTokens";
import Icon, { type IconSize } from "@/views/icon/Icon";
import { PROVIDER_GLYPHS, PROVIDER_MARKS } from "@/views/icon/providerMarkData";

type Props = {
  providerId: string;
  /** A custom endpoint the user set up (LiteLLM, a company gateway): a server mark, whatever its id. */
  isCustom?: boolean;
  size?: IconSize;
};

/**
 * A model provider's mark, as the desktop's `ProviderMark`: the brand-color variant when the brand ships one, else
 * the mono mark in its brand color. A provider without a mark gets a cloud.
 */
export default function ProviderMark({ providerId, isCustom, size = "md" }: Props) {
  const tokens = useThemeTokens();
  const mark = isCustom ? undefined : PROVIDER_MARKS[providerId];
  if (!mark) return <Icon icon={isCustom ? Server : Cloud} size={size} color={tokens.colors.textSecondary} />;
  const xml = PROVIDER_GLYPHS[mark.colorGlyph ?? mark.glyph];
  if (!xml) return <Icon icon={Cloud} size={size} color={tokens.colors.textSecondary} />;
  const pixels = tokens.iconSize[size];
  return <SvgXml xml={xml} width={pixels} height={pixels} color={providerMarkColor(mark.brandColor, tokens)} />;
}
