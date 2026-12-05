import type { Job } from "@shared/contracts/generated/daemon";
import { useCallback, useRef, useState } from "react";
import { useScheduledJobActions } from "../../hooks/useScheduledJobs";

const RUNS_PANE_MIN_WIDTH = 160;
const RUNS_PANE_DEFAULT_WIDTH = 320;

type UseScheduledJobDetailStateParams = {
  job: Job;
  onBack: () => void;
};

/** Owns local action and dialog state for the scheduled job detail view. */
export function useJobDetail({ job, onBack }: UseScheduledJobDetailStateParams) {
  const { pause, resume, remove, runNow } = useScheduledJobActions(job.id);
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

  const handleRunNow = useCallback(async () => {
    await runNow.mutateAsync();
  }, [runNow.mutateAsync]);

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
  };
}
