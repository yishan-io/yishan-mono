package claudestream

import (
	"slices"
	"strings"
)

// Command is a slash command the CLI offers: a built-in, a custom command, a
// skill or a plugin command. It is sent as "/<Name> <args>".
type Command struct {
	Name         string
	Description  string
	ArgumentHint string
	Aliases      []string
	Builtin      bool
}

// Agent is a subagent the CLI offers; "@agent-<Name>" in a prompt runs it.
type Agent struct {
	Name        string
	Description string
}

// hiddenBuiltins are built-ins that do nothing useful, or harm the session,
// in a stream-json host. Checked against claude 2.1.345 (see the task notes):
//   - clear starts a new Claude session id; the next restart resumes the old one
//   - model and effort bypass the session's model and effort controls
//   - color, focus and heapdump drive the terminal UI
//   - agents is removed and extra-usage renamed
var hiddenBuiltins = []string{
	"clear", "model", "effort", "color", "focus", "heapdump", "agents", "extra-usage",
	"workflow-launch-exec",
}

type initCommand struct {
	Name         string   `json:"name"`
	Description  string   `json:"description"`
	ArgumentHint string   `json:"argumentHint"`
	Aliases      []string `json:"aliases"`
	Builtin      bool     `json:"builtin"`
}

type initAgent struct {
	Name        string `json:"name"`
	Description string `json:"description"`
}

// commands keeps the commands a chat can run; nil when the reply listed none.
func (r initReply) commands() []Command {
	if r.Commands == nil {
		return nil
	}
	out := make([]Command, 0, len(r.Commands))
	for _, c := range r.Commands {
		if c.Name == "" || strings.HasPrefix(c.Name, "__") || (c.Builtin && slices.Contains(hiddenBuiltins, c.Name)) {
			continue
		}
		out = append(out, Command{
			Name: c.Name, Description: c.Description, ArgumentHint: c.ArgumentHint,
			Aliases: c.Aliases, Builtin: c.Builtin,
		})
	}
	return out
}

// agents returns the reply's subagents; nil when it listed none.
func (r initReply) agents() []Agent {
	if r.Agents == nil {
		return nil
	}
	out := make([]Agent, 0, len(r.Agents))
	for _, a := range r.Agents {
		if a.Name != "" {
			out = append(out, Agent{Name: a.Name, Description: a.Description})
		}
	}
	return out
}

// Commands returns the slash commands the running CLI reported at its last
// start.
func (s *Session) Commands() []Command {
	s.mu.Lock()
	defer s.mu.Unlock()
	return slices.Clone(s.commands)
}

// Agents returns the subagents the running CLI reported at its last start.
func (s *Session) Agents() []Agent {
	s.mu.Lock()
	defer s.mu.Unlock()
	return slices.Clone(s.agents)
}
