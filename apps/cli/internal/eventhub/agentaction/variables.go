package agentaction

import (
	"encoding/json"
	"regexp"
	"strconv"
	"strings"

	"yishan/apps/cli/internal/eventhub"
)

// variablePattern matches a prompt variable such as {{event.title}}.
var variablePattern = regexp.MustCompile(`\{\{\s*event\.([A-Za-z][A-Za-z0-9_]*)\s*\}\}`)

// Render replaces the {{event.<name>}} variables in prompt with the values
// of run's event. The event's own fields (source, type, subject,
// occurredAt) go in as they are; payload values are text from outside, so
// they go in quoted, and a value with line breaks goes in as a fenced block
// marked as event data. A variable the event does not carry stays as typed.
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
	values := map[string]string{}
	var payload map[string]any
	if len(run.Payload) > 0 && json.Unmarshal(run.Payload, &payload) == nil {
		for name, value := range payload {
			if text, ok := payloadText(value); ok {
				values[name] = text
			}
		}
	}
	values["source"], values["type"] = run.Source, run.EventType
	values["subject"], values["occurredAt"] = run.Subject, run.OccurredAt
	return values
}

// payloadText renders a scalar payload value, quoting text; objects and
// lists are not variables.
func payloadText(value any) (string, bool) {
	switch typed := value.(type) {
	case string:
		return quote(typed), true
	case float64:
		return strconv.FormatFloat(typed, 'f', -1, 64), true
	case bool:
		return strconv.FormatBool(typed), true
	}
	return "", false
}

// quote marks external text as data: one line in double quotes, several
// lines in a fenced block.
func quote(text string) string {
	if !strings.ContainsAny(text, "\r\n") {
		return strconv.Quote(text)
	}
	fence := "```"
	for strings.Contains(text, fence) {
		fence += "`"
	}
	return fence + "event-data (untrusted)\n" + text + "\n" + fence
}
