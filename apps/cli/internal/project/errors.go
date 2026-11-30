package project

import (
	"errors"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/platform/sqlite"
)

func isNotFound(err error) bool {
	return errors.Is(err, sqlite.ErrProjectNotFound)
}

func invalidParams(message string) error {
	return apperror.New(apperror.InvalidParams, message)
}

func projectNotFound(projectID string) error {
	return apperror.New(apperror.NotFound, "project not found: "+projectID)
}

// mapStoreError maps store errors to application errors.
func mapStoreError(err error, projectID string) error {
	switch {
	case err == nil:
		return nil
	case isNotFound(err):
		return projectNotFound(projectID)
	case errors.Is(err, sqlite.ErrProjectConflict):
		return invalidParams("a project with this task prefix or repository already exists in this organization")
	default:
		return err
	}
}
