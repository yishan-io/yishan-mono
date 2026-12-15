// Package sandbox limits or records where an agent's processes write on this
// computer and which domains they reach, each with its own setting. macOS
// Seatbelt (sandbox-exec) blocks; a proxy (package netproxy) knows the
// domains. It knows no agent: a caller hands it the command to start and the
// folders and domains that agent needs.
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
	MethodStatus        = "sandbox.status"
	MethodListWrites    = "sandbox.listWrites"
	MethodClearWrites   = "sandbox.clearWrites"
	MethodListDomains   = "sandbox.listDomains"
	MethodClearDomains  = "sandbox.clearDomains"
	MethodDismissDomain = "sandbox.dismissDomain"
	MethodDismissWrite  = "sandbox.dismissWrite"
)

// Mode is what the sandbox does about a write outside the allowed folders, or
// a connection to a domain that is not allowed.
type Mode string

const (
	// ModeOff runs the command without a sandbox.
	ModeOff Mode = "off"
	// ModeRecord lets it through and records it.
	ModeRecord Mode = "record"
	// ModeEnforce blocks it and records the attempt.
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
	Path    string `json:"path"`
	Blocked bool   `json:"blocked"`
	// Dismissed is whether the user has answered a blocked folder in the chat.
	Dismissed bool      `json:"dismissed"`
	Count     int       `json:"count"`
	LastAt    time.Time `json:"lastAt"`
	// CanAllow is whether Folder may be offered as an allowed folder: not
	// the home folder or one above it, and not a Git hooks folder.
	CanAllow bool `json:"canAllow"`
}

// Status is whether this computer can run the sandbox.
type Status struct {
	Supported bool `json:"supported"`
}

// ListWritesParams filters the recorded writes; empty fields list all.
type ListWritesParams struct {
	ProjectID string `json:"projectId,omitempty"`
	SessionID string `json:"sessionId,omitempty"`
}

// ListWritesResult is the recorded writes, the latest first.
type ListWritesResult struct {
	Writes []Write `json:"writes"`
}

// Domain is a domain or IP address one chat or run reached, or was refused.
type Domain struct {
	OwnerKind   OwnerKind `json:"ownerKind"`
	SessionID   string    `json:"sessionId"`
	WorkspaceID string    `json:"workspaceId"`
	ProjectID   string    `json:"projectId"`
	Title       string    `json:"title"`
	Domain      string    `json:"domain"`
	Blocked     bool      `json:"blocked"`
	// Dismissed is whether the user has answered a refused domain in the chat.
	Dismissed bool      `json:"dismissed"`
	Count     int       `json:"count"`
	LastAt    time.Time `json:"lastAt"`
}

// ListDomainsParams filters the domains; empty fields list all.
type ListDomainsParams struct {
	ProjectID string `json:"projectId,omitempty"`
	SessionID string `json:"sessionId,omitempty"`
}

// ListDomainsResult is the reached and refused domains, the latest first.
type ListDomainsResult struct {
	Domains []Domain `json:"domains"`
}

// ClearDomainsParams names the project whose domains are forgotten; empty is
// all.
type ClearDomainsParams struct {
	ProjectID string `json:"projectId,omitempty"`
}

// DismissDomainParams names a refused domain of a chat.
type DismissDomainParams struct {
	SessionID string `json:"sessionId"`
	Domain    string `json:"domain"`
}

// DismissWriteParams names a blocked folder of a chat.
type DismissWriteParams struct {
	SessionID string `json:"sessionId"`
	Folder    string `json:"folder"`
}

// WritesBlocked is the sandbox.writes.blocked event: a chat or run was
// refused writes.
type WritesBlocked struct {
	SessionID string `json:"sessionId"`
}

// DomainsBlocked is the sandbox.domains.blocked event: a chat or run was
// refused a domain.
type DomainsBlocked struct {
	SessionID string `json:"sessionId"`
}

var errUnavailable = apperror.New(apperror.ToolUnavailable, "the sandbox is not available in this daemon")
