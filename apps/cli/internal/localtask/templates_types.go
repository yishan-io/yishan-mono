package localtask

import "errors"

var ErrInvalidTemplates = errors.New("invalid task templates")

// BuiltInTemplate returns the standard task template.
func BuiltInTemplate() Template {
	return Template{
		ID:      "default",
		Name:    "Standard task",
		Content: "## Goal\n\n## Context\n\n## Acceptance Criteria\n\n- \n\n## Notes\n",
	}
}

// Template is one personal Markdown task description template.
type Template struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Content string `json:"content"`
}

// TemplatesData is the serialised profile/account preference file.
type TemplatesData struct {
	Version        int        `json:"version"`
	Templates      []Template `json:"templates"`
	AgentDefaultID string     `json:"agentDefaultId"`
}
