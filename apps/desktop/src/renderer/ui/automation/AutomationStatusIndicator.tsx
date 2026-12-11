import { StatusIndicator, type StatusIndicatorColor } from "@renderer/ui/common/StatusIndicator";
import { useTranslation } from "react-i18next";

type AutomationStatusIndicatorVariant = "detail" | "compact";

type AutomationStatusIndicatorProps = {
  /** The automation's lifecycle status to present. */
  status: string;
  /** The layout density for the status indicator. Defaults to detail. */
  variant?: AutomationStatusIndicatorVariant;
};

type StatusIndicatorPresentation = {
  dotSize: number;
  gap: number;
  labelColor: "text.primary" | "text.secondary";
};

const STATUS_COLOR_BY_AUTOMATION_STATUS: Record<string, StatusIndicatorColor> = {
  active: "success",
  paused: "disabled",
  disabled: "disabled",
};

const PRESENTATION_BY_VARIANT: Record<AutomationStatusIndicatorVariant, StatusIndicatorPresentation> = {
  detail: { dotSize: 8, gap: 0.75, labelColor: "text.primary" },
  compact: { dotSize: 7, gap: 0.5, labelColor: "text.secondary" },
};

/** Renders the translated lifecycle status of an automation. */
export function AutomationStatusIndicator({ status, variant = "detail" }: AutomationStatusIndicatorProps) {
  const { t } = useTranslation();
  const presentation = PRESENTATION_BY_VARIANT[variant];
  const color = STATUS_COLOR_BY_AUTOMATION_STATUS[status] ?? "disabled";

  return <StatusIndicator label={t(`automation.status.${status}`)} color={color} {...presentation} />;
}
