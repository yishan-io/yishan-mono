// Package memory is the Yishan agent's memory: the <memory> section of its
// system prompt and the memory_search, memory_read and memory_save tools.
// They call the daemon's memory service directly and see the scopes of the
// session: its project and, unless it runs on a remote host, the user's own.
package memory

import (
	"context"
	"sync"

	"github.com/Pi-in-Go/PiG/ai"
	"github.com/Pi-in-Go/PiG/coding/extension"
	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/nativeagent/scope"
)

// SectionName is the prompt section that holds the session's memory.
const SectionName = "memory"

// Backend is the memory service the extension uses; *memory.Service is one.
type Backend interface {
	RenderContent(ctx context.Context, req memory.RenderRequest) (string, error)
	Search(ctx context.Context, req memory.SearchRequest) ([]index.SearchResult, error)
	Get(ctx context.Context, t memory.Target, slug string) (entry.Entry, error)
	Save(ctx context.Context, req memory.SaveRequest) (entry.Entry, error)
	Supersede(ctx context.Context, origin memory.Origin, t memory.Target, slug string, by string) (entry.Entry,
		error)
	// RecordToolUse logs one memory tool call in the usage log.
	RecordToolUse(ctx context.Context, use memory.ToolUse) error
}

// Extension adds the memory section and registers the memory tools for a
// Yishan agent session working in sc.
func Extension(backend Backend, sc scope.Scope) extension.InlineExtension {
	ops := &operations{backend: backend, scope: sc, agent: memory.AgentYishan}
	return extension.NamedInlineExtension{
		Name:   "memory",
		Hidden: true,
		Factory: func(api extension.API) error {
			api.OnBeforeAgentStart(ops.beforeAgentStart)
			for _, tool := range ops.tools() {
				api.RegisterTool(tool)
			}
			return nil
		},
	}
}

// operations carries a session's memory: the backend, its scope, the agent
// the usage log names and the memory rendered for its prompt.
type operations struct {
	backend Backend
	scope   scope.Scope
	// agent names the session's agent in the usage log; empty records nothing.
	agent string

	mu       sync.Mutex
	rendered bool
	section  string
}

// beforeAgentStart adds the session's memory to the prompt. It is rendered
// once, at the first run, so entries saved later in the session leave the
// prompt, and the provider's cache of it, unchanged; the tools reach them.
func (o *operations) beforeAgentStart(
	ctx context.Context,
	event extension.BeforeAgentStartEvent,
) (extension.BeforeAgentStartEventResult, error) {
	content := o.memorySection(ctx)
	if content == "" {
		return extension.BeforeAgentStartEventResult{}, nil
	}
	options := extension.BeforeAgentStartOptions(ctx) // the run's shared options; later handlers see them
	if options == nil {
		options = &event.SystemPromptOptions
	}
	sections := ai.OrderedSections{}
	if options.Sections != nil {
		sections = append(sections, *options.Sections...)
	}
	sections = append(sections, ai.PromptSection{Name: SectionName, Value: &content})
	options.Sections = &sections
	return extension.BeforeAgentStartEventResult{}, nil
}

// memorySection renders the session's memory at the first call. A failure is
// logged and retried at the next run.
func (o *operations) memorySection(ctx context.Context) string {
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.rendered {
		return o.section
	}
	content, err := o.backend.RenderContent(ctx, memory.RenderRequest{
		ProjectID: o.scope.ProjectID, RemoteHost: o.scope.RemoteHost, Caller: o.caller(),
	})
	if err != nil {
		log.Warn().Err(err).Msg("Yishan agent: memory is left out of the prompt")
		return ""
	}
	o.rendered, o.section = true, content
	return content
}

// caller names the session in the usage log.
func (o *operations) caller() memory.Caller {
	return memory.Caller{Agent: o.agent, SessionID: o.scope.SessionID}
}

// record logs one tool call: count is its number of results, err its
// failure. A failure to record is the backend's to log.
func (o *operations) record(ctx context.Context, tool string, count int, err error) {
	if o.agent == "" {
		return
	}
	_ = o.backend.RecordToolUse(ctx, memory.ToolUse{
		Caller: o.caller(), ProjectID: o.scope.ProjectID, Tool: tool, ResultCount: count, Failed: err != nil,
	}) // recording never fails the tool call
}
