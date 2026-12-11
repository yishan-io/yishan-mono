package localtask

import "strings"

// FormatBrief renders the read-only synthetic task document that task read
// shows, the same in the CLI and the agent tools.
func FormatBrief(task Task) string {
	project := "global"
	if task.ProjectID != nil {
		project = *task.ProjectID
	}
	tags := "none"
	if len(task.Tags) > 0 {
		tags = strings.Join(task.Tags, ", ")
	}
	description := task.Description
	if description == "" {
		description = "No description provided."
	}
	lines := []string{
		"# " + task.Title, "",
		"**ID:** " + task.ID, "**Project:** " + project, "**Created:** " + task.CreatedAt,
		"**Updated:** " + task.UpdatedAt, "**Status:** " + string(task.Status),
		"**Priority:** " + string(task.Priority), "**Tags:** " + tags,
	}
	if task.ExternalURL != nil {
		lines = append(lines, "**External link:** "+*task.ExternalURL)
	}
	lines = append(lines, "", "## Description", "", description, "")
	return strings.Join(lines, "\n")
}
