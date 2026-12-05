import { selectCloudOrganization, sessionStore } from "@renderer/domains/session";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import recordStartSound from "../../../../../../assets/record-start.mp3";
import { transcribeVoice } from "../../../mutations/voiceMutations";

const MAX_RECORDING_MS = 60_000;
const AUDIO_BITS_PER_SECOND = 48_000;

function resolveAudioMimeType(): string | undefined {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  return candidates.find((candidate) => MediaRecorder.isTypeSupported(candidate));
}

type Input = {
  onText: (text: string) => Promise<void> | void;
  disabled?: boolean;
  disabledMessage?: string;
};

/** Records speech and turns it into text. */
export function useVoiceRecording({ onText, disabled = false, disabledMessage }: Input) {
  const { t } = useTranslation();
  const [recordingState, setRecordingState] = useState<"idle" | "recording" | "transcribing">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [stream, setStream] = useState<MediaStream | null>(null);
  /** Ends the running recording; `send` is false to throw it away. */
  const endRef = useRef<((send: boolean) => void) | null>(null);

  useEffect(() => () => endRef.current?.(false), []);

  const transcribe = async (audio: Blob, durationSeconds: number) => {
    setRecordingState("transcribing");
    try {
      const organizationId = selectCloudOrganization(sessionStore.getState())?.id;
      if (!organizationId) throw new Error(t("agentChat.voice.noOrganization"));
      if (audio.size === 0) throw new Error(t("agentChat.voice.noAudio"));
      await onText(await transcribeVoice({ organizationId, audio, durationSeconds }));
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setRecordingState("idle");
    }
  };

  const record = async () => {
    if (disabled) throw new Error(disabledMessage ?? t("agentChat.voice.unavailable"));
    if (!navigator.mediaDevices?.getUserMedia) throw new Error(t("agentChat.voice.unsupported"));

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const releaseMicrophone = () => {
      for (const track of stream.getTracks()) track.stop();
    };
    try {
      const mimeType = resolveAudioMimeType();
      const recorder = new MediaRecorder(stream, {
        audioBitsPerSecond: AUDIO_BITS_PER_SECOND,
        ...(mimeType ? { mimeType } : {}),
      });
      const chunks: Blob[] = [];
      const startedAt = Date.now();
      // A recording that ends by itself, such as when the microphone is unplugged, is sent too.
      let shouldSend = true;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };

      recorder.onstop = () => {
        clearTimeout(stopTimer);
        clearInterval(countTimer);
        releaseMicrophone();
        endRef.current = null;
        setStream(null);
        if (!shouldSend) return;
        const seconds = Math.ceil((Date.now() - startedAt) / 1_000);
        const audio = new Blob(chunks, { type: recorder.mimeType || mimeType || "audio/webm" });
        void transcribe(audio, Math.max(1, Math.min(60, seconds)));
      };

      recorder.start(1_000);
      const end = (send: boolean) => {
        shouldSend = send;
        if (recorder.state === "recording") recorder.stop();
      };
      const stopTimer = setTimeout(() => end(true), MAX_RECORDING_MS);
      const countTimer = setInterval(() => setElapsedSeconds((seconds) => seconds + 1), 1_000);
      endRef.current = end;
    } catch (error) {
      releaseMicrophone();
      throw error;
    }

    setStream(stream);
    setElapsedSeconds(0);
    setRecordingState("recording");
    const sound = new Audio(recordStartSound);
    sound.currentTime = 0.4;
    sound.play().catch(() => {});
  };

  const startRecording = async () => {
    setErrorMessage(null);
    try {
      await record();
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    }
  };

  const sendRecording = () => {
    setRecordingState("transcribing");
    endRef.current?.(true);
  };

  const cancelRecording = useCallback(() => {
    endRef.current?.(false);
    setRecordingState("idle");
  }, []);

  useEffect(() => {
    if (recordingState !== "recording") {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }

      event.preventDefault();
      cancelRecording();
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [cancelRecording, recordingState]);

  return { recordingState, errorMessage, elapsedSeconds, stream, startRecording, sendRecording, cancelRecording };
}
