package task

import (
	"context"
	_ "embed"
	"strings"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"
)

// SectionName is the prompt section that holds Guide.
const SectionName = "local_tasks"

// guideMarkdown says when and how to use the task tools. The Yishan agent's
// prompt carries it, and so do the instructions of `yishan mcp`.
//
//go:embed guide.md
var guideMarkdown string

// Guide returns the rules for using the task tools.
func Guide() string { return strings.TrimSpace(guideMarkdown) }

// addGuide adds Guide to the prompt of every run.
func addGuide(
	ctx context.Context,
	event extension.BeforeAgentStartEvent,
) (extension.BeforeAgentStartEventResult, error) {
	options := extension.BeforeAgentStartOptions(ctx) // the run's shared options; later handlers see them
	if options == nil {
		options = &event.SystemPromptOptions
	}
	content := Guide()
	sections := ai.OrderedSections{}
	if options.Sections != nil {
		sections = append(sections, *options.Sections...)
	}
	sections = append(sections, ai.PromptSection{Name: SectionName, Value: &content})
	options.Sections = &sections
	return extension.BeforeAgentStartEventResult{}, nil
}
