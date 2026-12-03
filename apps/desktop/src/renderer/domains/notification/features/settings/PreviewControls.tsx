import { Box, Button, MenuItem, Stack } from "@mui/material";
import { SettingsCompactSelect } from "@renderer/ui/settings/SettingsCompactSelect";
import type { NotificationEventType } from "@shared/notifications/notificationPreferences";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { BiCheckCircle, BiLoaderAlt, BiXCircle } from "react-icons/bi";
import { EVENTS } from "./settingsCatalog";

type Props = {
  status: "inProgress" | "success" | "failed" | null;
  disabled: boolean;
  onPreview: (eventType: NotificationEventType) => void;
};

/** Picks an event type, previews its notification and shows how that went. */
export function PreviewControls({ status, disabled, onPreview }: Props) {
  const { t } = useTranslation();
  const [eventType, setEventType] = useState<NotificationEventType>("run-finished");
  const isDisabled = disabled || status === "inProgress";

  return (
    <Stack
      direction="row"
      spacing={0.75}
      sx={{
        alignItems: "center",
      }}
    >
      <SettingsCompactSelect
        width={180}
        value={eventType}
        disabled={isDisabled}
        slotProps={{ input: { "aria-label": t("org.settings.notifications.preview.eventTypeLabel") } }}
        onChange={(event) => setEventType(event.target.value as NotificationEventType)}
      >
        {EVENTS.map(({ type, labelKey }) => (
          <MenuItem key={type} value={type}>
            {t(labelKey)}
          </MenuItem>
        ))}
      </SettingsCompactSelect>
      {status ? (
        <Box
          role="img"
          aria-label={t(`org.settings.notifications.preview.status.${status}`)}
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: status === "success" ? "success.main" : status === "failed" ? "error.main" : "text.secondary",
            "@keyframes previewSpin": {
              from: { transform: "rotate(0deg)" },
              to: { transform: "rotate(360deg)" },
            },
            "& .preview-icon": {
              transformOrigin: "center",
              animation: status === "inProgress" ? "previewSpin 0.8s linear infinite" : "none",
            },
          }}
        >
          {status === "success" ? (
            <BiCheckCircle className="preview-icon" size={16} />
          ) : status === "failed" ? (
            <BiXCircle className="preview-icon" size={16} />
          ) : (
            <BiLoaderAlt className="preview-icon" size={16} />
          )}
        </Box>
      ) : null}
      <Button variant="outlined" size="small" disabled={isDisabled} onClick={() => onPreview(eventType)}>
        {t("org.settings.notifications.preview.button")}
      </Button>
    </Stack>
  );
}
