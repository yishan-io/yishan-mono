import { ToggleButton, ToggleButtonGroup, Tooltip } from "@mui/material";
import type { AppThemePreference } from "@renderer/domains/preferences";
import type { IconType } from "react-icons";
import { LuLaptop, LuMoon, LuSun } from "react-icons/lu";

const themeOptions: Array<{
  preference: AppThemePreference;
  title: string;
  ariaLabel: string;
  icon: IconType;
}> = [
  {
    preference: "system",
    title: "org.menu.theme.system",
    ariaLabel: "org.menu.theme.systemAria",
    icon: LuLaptop,
  },
  {
    preference: "light",
    title: "org.menu.theme.light",
    ariaLabel: "org.menu.theme.lightAria",
    icon: LuSun,
  },
  {
    preference: "dark",
    title: "org.menu.theme.dark",
    ariaLabel: "org.menu.theme.darkAria",
    icon: LuMoon,
  },
];

export interface AppMenuThemeControlsProps {
  themePreference: AppThemePreference;
  onChange: (preference: AppThemePreference) => void;
  translate: (key: string) => string;
}

/** Renders the horizontal app-theme selector used at the top of the app menu. */
export function ThemeControls({ themePreference, onChange, translate }: AppMenuThemeControlsProps) {
  return (
    <ToggleButtonGroup
      size="small"
      fullWidth
      exclusive
      value={themePreference}
      aria-label={translate("org.menu.theme.groupAria")}
      onChange={(_event, preference: AppThemePreference | null) => {
        if (preference) onChange(preference);
      }}
    >
      {themeOptions.map((themeOption) => {
        const ThemeIcon = themeOption.icon;

        return (
          <Tooltip key={themeOption.preference} title={translate(themeOption.title)}>
            <ToggleButton value={themeOption.preference} aria-label={translate(themeOption.ariaLabel)}>
              <ThemeIcon size={14} />
            </ToggleButton>
          </Tooltip>
        );
      })}
    </ToggleButtonGroup>
  );
}
