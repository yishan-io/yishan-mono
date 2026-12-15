import { Alert, Button, MenuItem, Select, Stack } from "@mui/material";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { useTranslation } from "react-i18next";
import { setSandboxMode } from "../../mutations/sandboxMutations";
import {
  SANDBOX_MODES,
  type SandboxMode,
  type SandboxPart,
  type SandboxSettings,
} from "../../queries/sandboxPreference";

/** Stands for "the default" in the mode menu, which needs a non-empty value. */
const INHERIT = "inherit";

/** Where each kind of limits has its texts. */
const LIMITS_TEXTS = { write: "settings.sandbox", network: "settings.networkLimits" } as const;

type Props = {
  part: SandboxPart;
  settings: SandboxSettings;
  /** Null for the default of all projects. */
  projectId: string | null;
  disabled: boolean;
};

/** The write or the network mode of all projects, or of one with whether it follows the default. */
export function LimitsModeRow({ part, settings, projectId, disabled }: Props) {
  const { t } = useTranslation();
  const texts = LIMITS_TEXTS[part];
  const defaultMode = settings[part].mode;
  const mode = projectId ? settings.projects[projectId]?.[part].mode : defaultMode;
  const modeName = (option: SandboxMode) => t(`settings.sandbox.mode.options.${option}`);
  const description = t(`${texts}.mode.descriptions.${mode ?? defaultMode}`);

  return (
    <SettingsControlRow
      title={t(`${texts}.mode.label`)}
      description={
        !projectId
          ? description
          : mode === undefined
            ? t("settings.agentLimits.followsDefault", { mode: modeName(defaultMode) })
            : `${t("settings.agentLimits.overrides", { mode: modeName(defaultMode) })} ${description}`
      }
      control={
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          {projectId && mode !== undefined ? (
            <Button size="small" disabled={disabled} onClick={() => void setSandboxMode(projectId, part, undefined)}>
              {t("settings.agentLimits.useDefault")}
            </Button>
          ) : null}
          <Select
            sx={{ width: 220, maxWidth: "100%" }}
            value={mode ?? INHERIT}
            disabled={disabled}
            onChange={({ target: { value } }) =>
              void setSandboxMode(projectId, part, value === INHERIT ? undefined : (value as SandboxMode))
            }
            slotProps={{ input: { "aria-label": t(`${texts}.mode.label`) } }}
          >
            {projectId ? (
              <MenuItem value={INHERIT}>
                {t("settings.agentLimits.inheritOption", { mode: modeName(defaultMode) })}
              </MenuItem>
            ) : null}
            {SANDBOX_MODES.map((option) => (
              <MenuItem key={option} value={option}>
                {modeName(option)}
              </MenuItem>
            ))}
          </Select>
        </Stack>
      }
    />
  );
}

/** What a mode that limits or records does not cover, and when a change applies. */
export function LimitsNote({ part, mode }: { part: SandboxPart; mode: SandboxMode }) {
  const { t } = useTranslation();
  if (mode === "off") return null;
  return (
    <Alert severity={part === "network" && mode === "record" ? "info" : "warning"}>
      {t(part === "write" ? "settings.sandbox.nestedWarning" : `settings.networkLimits.notes.${mode}`)}
    </Alert>
  );
}
