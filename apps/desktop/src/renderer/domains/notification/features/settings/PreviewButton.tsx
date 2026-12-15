import { TooltipIconButton } from "@renderer/ui/common/TooltipIconButton";
import { useTranslation } from "react-i18next";
import { LuCircleCheck, LuCircleX, LuLoaderCircle, LuPlay } from "react-icons/lu";
import type { PreviewStatus } from "./usePreviews";

type Props = {
  eventLabel: string;
  /** How this event's last preview went, while it is shown. */
  status: PreviewStatus;
  onPreview: () => void;
};

/** Plays one event's notification and sound, and shows how that went in place of its icon. */
export function PreviewButton({ eventLabel, status, onPreview }: Props) {
  const { t } = useTranslation();
  const label = status
    ? t(`org.settings.notifications.preview.status.${status}`)
    : `${t("org.settings.notifications.preview.button")} ${eventLabel}`;

  return (
    <TooltipIconButton
      label={label}
      size="small"
      disabled={status === "inProgress"}
      onClick={onPreview}
      sx={{
        color: status === "success" ? "success.main" : status === "failed" ? "error.main" : "text.secondary",
        "@keyframes previewSpin": { from: { transform: "rotate(0deg)" }, to: { transform: "rotate(360deg)" } },
        "& .preview-spin": { animation: "previewSpin 0.8s linear infinite" },
      }}
    >
      {status === "success" ? (
        <LuCircleCheck size={16} />
      ) : status === "failed" ? (
        <LuCircleX size={16} />
      ) : status === "inProgress" ? (
        <LuLoaderCircle className="preview-spin" size={16} />
      ) : (
        <LuPlay size={16} />
      )}
    </TooltipIconButton>
  );
}
