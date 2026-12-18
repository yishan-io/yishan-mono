// Package role holds the subagent roles of the Yishan agent: what a child
// session delegated through the Agent tool is for, which tools it gets, which
// model it runs and the prompt it follows. A role is a markdown file with YAML
// frontmatter. The built-in roles are embedded; a user role in the agent home
// with the same name replaces one.
package role

import (
	"slices"
	"strings"
	"time"
)

// Access says whether a role's runs may change files, which decides how they
// are scheduled: read runs share a working directory, write runs take turns.
// A declared read access is also enforced: the run's commands and file tools
// write only temporary folders and caches, even with the user's write limits
// off. An inferred one is not.
type Access string

const (
	AccessRead  Access = "read"
	AccessWrite Access = "write"
)

// Source says where a role was loaded from.
type Source string

const (
	SourceBuiltin Source = "builtin"
	SourceUser    Source = "user"
)

// ContextFork starts the child from the parent's current branch instead of
// only the task prompt.
const ContextFork = "fork"

// writeTools are the tools that can change files; a role holding any of them
// is a write role unless it declares otherwise.
var writeTools = []string{"edit", "write", "bash"}

// Role is one subagent role.
type Role struct {
	Name        string
	Description string
	// Prompt is the role's instructions, added to the child's system prompt.
	Prompt string
	// Tools is the child's tool allowlist; nil gives it the parent's tools.
	Tools []string
	// Model is "provider/id"; empty runs the parent's model.
	Model string
	// Thinking is the reasoning level; empty keeps the parent's.
	Thinking string
	// Access is the declared access; empty infers it (EffectiveAccess).
	Access Access
	// Context is ContextFork or empty.
	Context  string
	MaxTurns int
	Timeout  time.Duration
	// Disabled keeps the role listed but unusable.
	Disabled bool

	Source Source
	// Path is the user role's file; empty for a built-in role.
	Path string
	// Overrides is set on a user role that replaces a built-in one.
	Overrides bool
	// Warnings are problems that do not stop the role from loading, such as
	// frontmatter keys this version does not know.
	Warnings []string
}

// EffectiveAccess is the declared access, or else write when the role may use
// a tool that changes files (inheriting the parent's tools included).
func (r Role) EffectiveAccess() Access {
	if r.Access != "" {
		return r.Access
	}
	if r.Tools == nil {
		return AccessWrite
	}
	for _, tool := range r.Tools {
		if slices.Contains(writeTools, tool) {
			return AccessWrite
		}
	}
	return AccessRead
}

// ModelRef splits Model into provider and model id; both are empty when the
// role does not choose a model.
func (r Role) ModelRef() (provider, id string) {
	provider, id, _ = strings.Cut(r.Model, "/")
	return provider, id
}

// UnknownTools lists the role's tools missing from known, in the role's order.
func (r Role) UnknownTools(known []string) []string {
	var unknown []string
	for _, tool := range r.Tools {
		if !slices.Contains(known, tool) {
			unknown = append(unknown, tool)
		}
	}
	return unknown
}
