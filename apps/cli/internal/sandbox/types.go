// Package sandbox limits or records where an agent's processes write on this
// computer, with macOS Seatbelt (sandbox-exec). It knows no agent: a caller
// hands it the command to start and the folders that agent needs.
//
// It protects against mistakes. It is not a security boundary: an allowed
// process can still ask programs outside the sandbox to write for it.
package sandbox

import (
	"time"

	"yishan/apps/cli/internal/apperror"
)

// RPC methods.
const (
	MethodStatus      = "sandbox.status"
	MethodListWrites  = "sandbox.listWrites"
	MethodClearWrites = "sandbox.clearWrites"
)

// Mode is what the sandbox does about a write outside the allowed folders.
type Mode string

const (
	// ModeOff runs the command without a sandbox.
	ModeOff Mode = "off"
	// ModeRecord lets the write through and records it.
	ModeRecord Mode = "record"
	// ModeEnforce blocks the write and records the attempt.
	ModeEnforce Mode = "enforce"
)

// OwnerKind is what started a sandboxed process.
type OwnerKind string

const (
	OwnerChat OwnerKind = "chat"
	OwnerRun  OwnerKind = "run"
)

// Owner is the chat or run a sandboxed process belongs to.
type Owner struct {
	Kind OwnerKind
	// SessionID is the agent session of the chat or run.
	SessionID   string
	WorkspaceID string
	ProjectID   string
	// Title names a run; empty for a chat.
	Title string
}

// Write is the writes of one program into one folder outside the allowed
// ones, by one chat or run. The system log drops events when it is busy, so
// Count is a lower bound.
type Write struct {
	OwnerKind   OwnerKind `json:"ownerKind"`
	SessionID   string    `json:"sessionId"`
	WorkspaceID string    `json:"workspaceId"`
	ProjectID   string    `json:"projectId"`
	Title       string    `json:"title"`
	Program     string    `json:"program"`
	Folder      string    `json:"folder"`
	// Path is the last path written in Folder.
	Path    string    `json:"path"`
	Blocked bool      `json:"blocked"`
	Count   int       `json:"count"`
	LastAt  time.Time `json:"lastAt"`
	// CanAllow is whether Folder may be offered as an allowed folder: not
	// the home folder or one above it, and not a Git hooks folder.
	CanAllow bool `json:"canAllow"`
}

// Status is whether this computer can run the sandbox.
type Status struct {
	Supported bool `json:"supported"`
}

// ListWritesParams filters the recorded writes; an empty ProjectID lists all.
type ListWritesParams struct {
	ProjectID string `json:"projectId,omitempty"`
}

// ListWritesResult is the recorded writes, the latest first.
type ListWritesResult struct {
	Writes []Write `json:"writes"`
}

var errUnavailable = apperror.New(apperror.ToolUnavailable, "the sandbox is not available in this daemon")
