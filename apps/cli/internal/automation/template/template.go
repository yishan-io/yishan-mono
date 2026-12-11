// Package template renders the prompt of an automation's action: each
// {{event.x}} in it is replaced by the value x of the event that started
// the run.
package template

import (
	"encoding/json"
	"regexp"
	"strconv"
	"strings"

	"yishan/apps/cli/internal/eventhub"
)

// bodyVariable names the payload value that is always a block: the body of a
// request or a comment, which is longer text even when it has one line.
const bodyVariable = "body"

// variablePattern matches a prompt variable such as {{event.title}}.
var variablePattern = regexp.MustCompile(`\{\{\s*event\.([A-Za-z][A-Za-z0-9_]*)\s*\}\}`)

// Render replaces the {{event.<name>}} variables in prompt with the values
// of run's event. The event's own fields (source, type, subject,
// occurredAt) go in as they are, except that a source may give the request's
// own type in its payload. Payload values are text from outside, so they go
// in quoted, and a value with line breaks goes in as a fenced block marked
// as event data, as does the body, whatever its length. A variable the event
// does not carry stays as typed.
func Render(prompt string, run eventhub.Run) string {
	values := eventValues(run)
	return variablePattern.ReplaceAllStringFunc(prompt, func(match string) string {
		name := variablePattern.FindStringSubmatch(match)[1]
		if value, ok := values[name]; ok {
			return value
		}
		return match
	})
}

func eventValues(run eventhub.Run) map[string]string {
	values := map[string]string{"type": run.EventType}
	var payload map[string]any
	if len(run.Payload) > 0 && json.Unmarshal(run.Payload, &payload) == nil {
		for name, value := range payload {
			if text, ok := payloadText(name, value); ok {
				values[name] = text
			}
		}
	}
	values["source"], values["subject"], values["occurredAt"] = run.Source, run.Subject, run.OccurredAt
	return values
}

// payloadText renders a scalar payload value, quoting text; objects and
// lists are not variables.
func payloadText(name string, value any) (string, bool) {
	switch typed := value.(type) {
	case string:
		if name == bodyVariable || strings.ContainsAny(typed, "\r\n") {
			return block(typed), true
		}
		return strconv.Quote(typed), true
	case float64:
		return strconv.FormatFloat(typed, 'f', -1, 64), true
	case bool:
		return strconv.FormatBool(typed), true
	}
	return "", false
}

// block marks external text as data in a fence the text cannot close.
func block(text string) string {
	fence := "```"
	for strings.Contains(text, fence) {
		fence += "`"
	}
	return fence + "event-data (untrusted)\n" + text + "\n" + fence
}
