// Package entry defines the memory entry file format: one fact per Markdown
// file named <slug>.md, with YAML frontmatter. It parses, validates and
// writes entry files, and renders the generated INDEX.md of a memory
// directory. It knows nothing about scopes, locks or the search index; the
// memory service owns those.
package entry

import "yishan/apps/cli/internal/apperror"

// Type says what kind of fact an entry records.
type Type string

const (
	TypeDecision   Type = "decision"
	TypeDiscovery  Type = "discovery"
	TypePreference Type = "preference"
	TypeConvention Type = "convention"
)

// Status says whether an entry is in force.
type Status string

const (
	StatusActive Status = "active"
	// StatusSuperseded keeps a replaced entry for history. It names its
	// replacement in SupersededBy and is not injected by default.
	StatusSuperseded Status = "superseded"
)

// DateLayout is the layout of the created and updated dates.
const DateLayout = "2006-01-02"

// FileExt is the extension of an entry file.
const FileExt = ".md"

// Entry is one memory entry. The slug is the file name without FileExt.
type Entry struct {
	Slug         string
	Type         Type
	Title        string
	Created      string
	Updated      string
	Source       string
	Status       Status
	SupersededBy string
	// Pinned entries are always injected in full.
	Pinned bool
	Body   string
}

var (
	// ErrInvalid marks an entry, slug or file that breaks the format.
	ErrInvalid = apperror.NewSentinel(apperror.InvalidParams, "invalid memory entry")
	// ErrNotFound marks a missing entry file.
	ErrNotFound = apperror.NewSentinel(apperror.NotFound, "memory entry not found")
)

// Valid reports whether t is a known entry type.
func (t Type) Valid() bool {
	switch t {
	case TypeDecision, TypeDiscovery, TypePreference, TypeConvention:
		return true
	default:
		return false
	}
}

func (s Status) valid() bool {
	return s == StatusActive || s == StatusSuperseded
}
