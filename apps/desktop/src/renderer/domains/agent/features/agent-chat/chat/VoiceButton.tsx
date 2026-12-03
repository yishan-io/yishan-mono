import { Box, IconButton, Tooltip } from "@mui/material";
import { Waveform } from "@renderer/ui/agent/VoiceWaveform";
import { useTranslation } from "react-i18next";
import { LuArrowUp, LuLoaderCircle, LuMic, LuX } from "react-icons/lu";
import { RoundButton } from "./RoundButton";
import { useVoiceRecording } from "./useVoiceRecording";

type Props = {
  onText: (text: string) => Promise<void> | void;
  disabled?: boolean;
  disabledMessage?: string;
};

export function VoiceButton({ onText, disabled = false, disabledMessage }: Props) {
  const { t } = useTranslation();
  const { recordingState, errorMessage, elapsedSeconds, stream, startRecording, sendRecording, cancelRecording } =
    useVoiceRecording({ onText, disabled, disabledMessage });

  const isBusy = recordingState !== "idle";
  const label = t(`agentChat.voice.${recordingState === "idle" ? "start" : recordingState}`);
  const title = errorMessage ?? (disabled && !isBusy ? (disabledMessage ?? label) : label);

  return (
    <Tooltip title={title} placement="top">
      <span>
        <Box
          sx={{
            position: "relative",
            zIndex: 2,
            display: "flex",
            alignItems: "center",
            width: isBusy ? 240 : 34,
            height: 34,
            flexShrink: 0,
            justifyContent: isBusy ? "flex-start" : "center",
          }}
        >
          <IconButton
            aria-label={label}
            onClick={() => void startRecording()}
            disabled={isBusy}
            sx={{
              width: isBusy ? 240 : 34,
              height: 34,
              justifyContent: isBusy ? "flex-start" : "center",
              gap: 1,
              px: isBusy ? 1.25 : 0,
              color: (theme) => (isBusy ? "common.white" : theme.palette.text.secondary),
              bgcolor: (theme) =>
                isBusy
                  ? recordingState === "recording"
                    ? "success.main"
                    : theme.palette.mode === "dark"
                      ? "background.paper"
                      : theme.palette.primary.main
                  : "transparent",
              border: isBusy ? "1px solid" : "1px solid transparent",
              borderColor: (theme) =>
                isBusy
                  ? recordingState === "recording"
                    ? "success.main"
                    : theme.palette.mode === "dark"
                      ? "divider"
                      : theme.palette.primary.main
                  : "transparent",
              boxShadow: isBusy ? 1 : 0,
              borderRadius: 999,
              transition: "width 160ms ease, background-color 120ms ease, border-color 120ms ease",
              "&:hover": {
                bgcolor: (theme) =>
                  isBusy
                    ? recordingState === "recording"
                      ? "success.dark"
                      : theme.palette.mode === "dark"
                        ? "action.hover"
                        : theme.palette.primary.dark
                    : theme.palette.action.hover,
              },
              "& .voice-spin-icon": {
                animation: "voice-spin 900ms linear infinite",
              },
              "@keyframes voice-spin": {
                "0%": { transform: "rotate(0deg)" },
                "100%": { transform: "rotate(360deg)" },
              },
            }}
          >
            {recordingState === "transcribing" ? (
              <LuLoaderCircle className="voice-spin-icon" color="currentColor" size={16} />
            ) : !isBusy ? (
              <LuMic size={16} />
            ) : null}
            {recordingState === "transcribing" ? (
              <Box
                sx={{
                  flex: 1,
                  pr: 3.5,
                  pl: 1,
                  fontSize: 12,
                  color: (theme) => (theme.palette.mode === "dark" ? "common.white" : "text.secondary"),
                  textAlign: "left",
                }}
              >
                {t("agentChat.voice.transcribingProgress")}
              </Box>
            ) : isBusy ? (
              <Waveform isActive elapsedSeconds={elapsedSeconds} stream={stream} />
            ) : null}
          </IconButton>
          {recordingState === "recording" ? (
            <Box
              sx={{
                position: "absolute",
                inset: 0,
                px: 0.5,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <RoundButton label={t("agentChat.voice.cancel")} tone="error" size={26} onClick={cancelRecording}>
                <LuX size={16} />
              </RoundButton>
              <RoundButton label={t("agentChat.voice.submit")} tone="primary" size={26} onClick={sendRecording}>
                <LuArrowUp size={16} />
              </RoundButton>
            </Box>
          ) : null}
        </Box>
      </span>
    </Tooltip>
  );
}
