package taskclient

import "strings"

// DescriptionSections builds a task description from its Goal, Context and
// Acceptance Criteria sections, leaving out the empty ones.
func DescriptionSections(goal string, contextText string, criteria []string) string {
	sections := make([]string, 0, 3)
	if goal != "" {
		sections = append(sections, "## Goal\n\n"+goal)
	}
	if contextText != "" {
		sections = append(sections, "## Context\n\n"+contextText)
	}
	if len(criteria) > 0 {
		bullets := make([]string, 0, len(criteria))
		for _, criterion := range criteria {
			bullets = append(bullets, "- "+criterion)
		}
		sections = append(sections, "## Acceptance Criteria\n\n"+strings.Join(bullets, "\n"))
	}
	return strings.Join(sections, "\n\n")
}
