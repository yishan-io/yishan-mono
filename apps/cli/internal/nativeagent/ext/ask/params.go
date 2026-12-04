package ask

import (
	"encoding/json"
	"strings"

	"yishan/apps/cli/internal/nativeagent/ui"
)

// params is ask_user's input after normalisation.
type params struct {
	Question      string
	Context       string
	Options       []ui.Option
	AllowMultiple bool
	AllowFreeform bool
}

type rawParams struct {
	Question      string            `json:"question"`
	Context       string            `json:"context"`
	Options       []json.RawMessage `json:"options"`
	AllowMultiple *bool             `json:"allowMultiple"`
	AllowFreeform *bool             `json:"allowFreeform"`
}

// parseParams decodes and normalises the tool input as pi-ask does: strings
// are trimmed, options may be strings or {title, description} objects, options
// without a title are dropped, and a free-form answer is allowed by default.
func parseParams(raw json.RawMessage) (params, error) {
	var in rawParams
	if err := json.Unmarshal(raw, &in); err != nil {
		return params{}, err
	}
	out := params{
		Question:      strings.TrimSpace(in.Question),
		Context:       strings.TrimSpace(in.Context),
		AllowMultiple: in.AllowMultiple != nil && *in.AllowMultiple,
		AllowFreeform: in.AllowFreeform == nil || *in.AllowFreeform,
	}
	for _, option := range in.Options {
		if parsed, ok := parseOption(option); ok {
			out.Options = append(out.Options, parsed)
		}
	}
	return out, nil
}

func parseOption(raw json.RawMessage) (ui.Option, bool) {
	var title string
	if json.Unmarshal(raw, &title) == nil {
		title = strings.TrimSpace(title)
		return ui.Option{Title: title}, title != ""
	}
	var object struct {
		Title       string `json:"title"`
		Description string `json:"description"`
	}
	if json.Unmarshal(raw, &object) != nil {
		return ui.Option{}, false
	}
	option := ui.Option{Title: strings.TrimSpace(object.Title), Description: strings.TrimSpace(object.Description)}
	return option, option.Title != ""
}

// question builds the structured question: a choice when there are options,
// free text otherwise.
func (p params) question() ui.Question {
	if len(p.Options) == 0 {
		return ui.Question{Kind: ui.KindText, Text: p.Question, Context: p.Context}
	}
	return ui.Question{
		Kind: ui.KindChoice, Text: p.Question, Context: p.Context, Options: p.Options,
		AllowMultiple: p.AllowMultiple, AllowFreeform: p.AllowFreeform,
	}
}
