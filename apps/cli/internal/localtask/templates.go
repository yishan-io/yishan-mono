package localtask

import (
	"context"
	_ "embed"
)

const builtInTemplateID = "default"

// standardTemplateContent is the Markdown body of the built-in template.
//
//go:embed templates/standard.md
var standardTemplateContent string

// Template is a Markdown task description template.
type Template struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Content string `json:"content"`
}

// BuiltInTemplate returns the standard task template.
func BuiltInTemplate() Template {
	return Template{ID: builtInTemplateID, Name: "Standard task", Content: standardTemplateContent}
}

// GetTaskTemplates returns the built-in template, the only one there is, as
// the agent default. A task-templates.json left by an earlier version is
// ignored.
func (s *Service) GetTaskTemplates(_ context.Context, _ struct{}) (TemplatesResult, error) {
	return TemplatesResult{Templates: []Template{BuiltInTemplate()}, AgentDefaultID: builtInTemplateID}, nil
}
