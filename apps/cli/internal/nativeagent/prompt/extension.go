package prompt

import (
	"context"
	"slices"

	"github.com/MichaelKinsy/PiG/coding/extension"
)

// Extension renders the whole system prompt before every agent run from the
// SDK's resolved inputs (active tools with their snippets and rules, project
// context files, skills, the sections other extensions added, cwd), replacing
// the SDK's own prompt. It must be bound after every extension that adds a
// section, since handlers run in binding order.
func Extension() extension.InlineExtension {
	return extension.NamedInlineExtension{
		Name:   "ys-system-prompt",
		Hidden: true,
		Factory: func(api extension.API) error {
			api.OnBeforeAgentStart(beforeAgentStart)
			return nil
		},
	}
}

func beforeAgentStart(
	_ context.Context,
	event extension.BeforeAgentStartEvent,
) (extension.BeforeAgentStartEventResult, error) {
	rendered := Render(FromOptions(event.SystemPromptOptions))
	return extension.BeforeAgentStartEventResult{SystemPrompt: &rendered}, nil
}

// FromOptions maps the SDK's system prompt inputs to Input. Hidden tools are
// reachable only through another tool, so they are not listed.
func FromOptions(opts extension.BuildSystemPromptOptions) Input {
	in := Input{CWD: opts.Cwd, Guidelines: slices.Clone(opts.PromptGuidelines)}
	for _, name := range opts.SelectedTools {
		if slices.Contains(opts.HiddenTools, name) {
			continue
		}
		in.Tools = append(
			in.Tools,
			Tool{Name: name, Snippet: opts.ToolSnippets[name], Guidelines: opts.ToolGuidelines[name]},
		)
	}
	for _, file := range opts.ContextFiles {
		in.ContextFiles = append(in.ContextFiles, ContextFile{Path: file.Path, Content: file.Content})
	}
	if opts.Sections != nil {
		for _, contributed := range *opts.Sections {
			if contributed.Value != nil {
				in.Sections = append(in.Sections, Section{Name: contributed.Name, Content: *contributed.Value})
			}
		}
	}
	for _, skill := range opts.Skills {
		if !skill.DisableModelInvocation {
			in.Skills = append(in.Skills, Skill{Name: skill.Name, Description: skill.Description, Path: skill.FilePath})
		}
	}
	return in
}
