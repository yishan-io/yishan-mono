package localtask

import (
	"context"
	"fmt"
	"strings"
)

// FinishPartialError reports that the outcome document was persisted but the
// done transition failed, so a retry only needs to repeat the status update.
type FinishPartialError struct {
	TaskID string
	Cause  error
}

// Error describes the partial success and the safe retry.
func (err *FinishPartialError) Error() string {
	return "outcome for task " + err.TaskID + " was saved, but marking the task done failed: " +
		err.Cause.Error() + "; run finish again to mark it done"
}

// Unwrap exposes the status-update failure for errors.Is and errors.As.
func (err *FinishPartialError) Unwrap() error { return err.Cause }

// ReadDocument returns the body of one approved Task Context document.
func (s *Service) ReadDocument(
	ctx context.Context,
	req LocalTaskReadDocumentParams,
) (LocalTaskDocumentResult, error) {
	task, directory, err := s.documentTarget(ctx, req.ID)
	if err != nil {
		return LocalTaskDocumentResult{}, err
	}
	document, err := ParseTaskDocument(req.Document)
	if err != nil {
		return LocalTaskDocumentResult{}, err
	}
	content, err := ReadDocument(directory, document)
	if err != nil {
		return LocalTaskDocumentResult{}, err
	}
	return LocalTaskDocumentResult{ID: task.ID, Document: string(document), Content: content}, nil
}

// WriteDocument replaces one approved Task Context document.
func (s *Service) WriteDocument(
	ctx context.Context,
	req LocalTaskWriteDocumentParams,
) (LocalTaskDocumentWriteResult, error) {
	task, directory, err := s.documentTarget(ctx, req.ID)
	if err != nil {
		return LocalTaskDocumentWriteResult{}, err
	}
	document, err := ParseTaskDocument(req.Document)
	if err != nil {
		return LocalTaskDocumentWriteResult{}, err
	}
	if strings.TrimSpace(req.Content) == "" {
		return LocalTaskDocumentWriteResult{}, fmt.Errorf("content is required: %w", ErrInvalidTask)
	}
	if err := WriteDocument(directory, document, req.Content); err != nil {
		return LocalTaskDocumentWriteResult{}, err
	}
	return LocalTaskDocumentWriteResult{ID: task.ID, Document: string(document)}, nil
}

// AppendNote appends content to one task's notes document.
func (s *Service) AppendNote(
	ctx context.Context,
	req LocalTaskAppendNoteParams,
) (LocalTaskDocumentWriteResult, error) {
	task, directory, err := s.documentTarget(ctx, req.ID)
	if err != nil {
		return LocalTaskDocumentWriteResult{}, err
	}
	if strings.TrimSpace(req.Content) == "" {
		return LocalTaskDocumentWriteResult{}, fmt.Errorf("content is required: %w", ErrInvalidTask)
	}
	if err := AppendNote(directory, req.Content); err != nil {
		return LocalTaskDocumentWriteResult{}, err
	}
	return LocalTaskDocumentWriteResult{ID: task.ID, Document: string(DocumentNotes)}, nil
}

// Finish stores the outcome, then marks the task done. The outcome is written
// first so a failed status update is a recognizable, safely retryable partial
// success instead of a lost outcome.
func (s *Service) Finish(ctx context.Context, req LocalTaskFinishParams) (LocalTaskFinishResult, error) {
	task, directory, err := s.documentTarget(ctx, req.ID)
	if err != nil {
		return LocalTaskFinishResult{}, err
	}
	if strings.TrimSpace(req.Outcome) == "" {
		return LocalTaskFinishResult{}, fmt.Errorf("outcome is required: %w", ErrInvalidTask)
	}
	if err := WriteDocument(directory, DocumentOutcome, req.Outcome); err != nil {
		return LocalTaskFinishResult{}, err
	}
	if task.Status == StatusDone {
		return LocalTaskFinishResult{ID: task.ID, Status: task.Status}, nil
	}
	return s.markTaskDone(ctx, task.ID)
}

func (s *Service) markTaskDone(ctx context.Context, taskID string) (LocalTaskFinishResult, error) {
	status := StatusDone
	updated, err := s.deps.Repository.Update(ctx, taskID, TaskUpdate{Status: &status})
	if err != nil {
		return LocalTaskFinishResult{}, &FinishPartialError{TaskID: taskID, Cause: err}
	}
	s.publishTaskChanged()
	return LocalTaskFinishResult{ID: updated.ID, Status: updated.Status}, nil
}

// documentTarget resolves one task and its daemon-derived context directory.
func (s *Service) documentTarget(ctx context.Context, rawID string) (Task, string, error) {
	taskID, err := requireIdentifier(rawID, "id")
	if err != nil {
		return Task{}, "", err
	}
	task, err := s.deps.Repository.Get(ctx, taskID)
	if err != nil {
		return Task{}, "", err
	}
	directory, err := s.resolveContextDirectory(task)
	if err != nil {
		return Task{}, "", err
	}
	if strings.TrimSpace(directory) == "" {
		return Task{}, "", fmt.Errorf("empty context directory: %w", ErrContextUnavailable)
	}
	return task, directory, nil
}
