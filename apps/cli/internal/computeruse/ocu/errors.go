package ocu

import (
	"fmt"

	"yishan/apps/cli/internal/apperror"
)

// ErrUnsupported is a system the pinned release has no build for.
var ErrUnsupported = apperror.NewSentinel(apperror.ToolUnavailable, "open-computer-use has no build for this system")

// ErrNotInstalled is an operation that needs an installed release.
var ErrNotInstalled = apperror.NewSentinel(apperror.ToolUnavailable, "open-computer-use is not installed")

// ChecksumError is a download whose sha256 is not the pinned one.
type ChecksumError struct {
	Asset string
	Want  string
	Got   string
}

func (e *ChecksumError) Error() string {
	return fmt.Sprintf("checksum mismatch for %s: want %s, got %s", e.Asset, e.Want, e.Got)
}

// ArchiveError is a release archive that cannot be extracted safely.
type ArchiveError struct {
	Entry  string
	Reason string
}

func (e *ArchiveError) Error() string {
	return fmt.Sprintf("archive entry %q: %s", e.Entry, e.Reason)
}

// DownloadError is a release download the server refused.
type DownloadError struct {
	Asset  string
	Status string
}

func (e *DownloadError) Error() string {
	return fmt.Sprintf("download %s: %s", e.Asset, e.Status)
}

// ErrNoPermissions is a system where OCU needs no permission onboarding.
var ErrNoPermissions = apperror.NewSentinel(
	apperror.ToolUnavailable, "open-computer-use needs no permission setup on this system",
)
