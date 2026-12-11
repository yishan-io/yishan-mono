import type { Automation } from "@yishan-io/core/daemon/generated";
import { useCallback, useRef, useState } from "react";
import { useAutomationActions } from "../../hooks/useAutomations";

const RUNS_PANE_MIN_WIDTH = 160;
const RUNS_PANE_DEFAULT_WIDTH = 320;

type UseAutomationDetailParams = {
  automation: Automation;
  onBack: () => void;
};

/** Owns local action and dialog state for the automation detail view. */
export function useAutomationDetail({ automation, onBack }: UseAutomationDetailParams) {
  const { pause, resume, remove, runNow, replay } = useAutomationActions(automation.id);
  const [runsPaneWidth, setRunsPaneWidth] = useState(RUNS_PANE_DEFAULT_WIDTH);
  const dragRef = useRef({ startX: 0, startWidth: 0 });
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);

  const handleResizeStart = useCallback(
    (clientX: number) => {
      dragRef.current = { startX: clientX, startWidth: runsPaneWidth };
    },
    [runsPaneWidth],
  );

  const handleResizeMove = useCallback((clientX: number) => {
    const delta = dragRef.current.startX - clientX;
    setRunsPaneWidth(Math.max(RUNS_PANE_MIN_WIDTH, dragRef.current.startWidth + delta));
  }, []);

  const handlePause = useCallback(() => {
    pause.mutate();
  }, [pause.mutate]);

  const handleResume = useCallback(() => {
    resume.mutate();
  }, [resume.mutate]);

  const handleConfirmDelete = useCallback(async () => {
    setIsDeleting(true);
    try {
      await remove.mutateAsync();
      onBack();
    } finally {
      setIsDeleting(false);
      setIsDeleteOpen(false);
    }
  }, [remove.mutateAsync, onBack]);

  const handleRunNow = useCallback(() => {
    runNow.mutate();
  }, [runNow.mutate]);

  const handleReplay = useCallback(
    (eventId: string) => {
      replay.mutate(eventId);
    },
    [replay.mutate],
  );

  return {
    selectedRunId,
    setSelectedRunId,
    runsPaneWidth,
    isEditOpen,
    isDeleteOpen,
    isDeleting,
    setIsEditOpen,
    setIsDeleteOpen,
    handleResizeStart,
    handleResizeMove,
    handlePause,
    handleResume,
    handleConfirmDelete,
    handleRunNow,
    handleReplay,
  };
}
