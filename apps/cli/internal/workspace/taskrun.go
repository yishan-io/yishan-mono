package workspace

import "strings"

// taskRunTitleRunes bounds the tab title taken from a task run's prompt.
const taskRunTitleRunes = 40

// TaskRunTitle is the title of the tab a task run opens in: its prompt,
// shortened.
func TaskRunTitle(prompt string) string {
	runes := []rune(strings.TrimSpace(prompt))
	if len(runes) == 0 {
		return "Task Run"
	}
	if len(runes) > taskRunTitleRunes {
		return "Task: " + string(runes[:taskRunTitleRunes]) + "…"
	}
	return "Task: " + string(runes)
}
