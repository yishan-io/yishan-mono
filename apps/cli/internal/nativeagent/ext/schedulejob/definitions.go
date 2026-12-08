package schedulejob

import (
	"context"
	"embed"
	"encoding/json"
	"strings"

	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/toolschema"
)

// schemas holds the tools' input schemas, one formatted JSON file per tool.
//
//go:embed schemas/*.json
var schemas embed.FS

var createGuidelines = []string{
	"Use scheduled_job_create when the user wants an agent prompt to run on a schedule. Each run is a new, " +
		"unattended Yishan agent session in the project's primary checkout or the local folder: nobody can " +
		"answer questions and it does not see this conversation, so write a self-contained prompt that says " +
		"what to do and what to report.",
	"cronExpression has five fields: minute hour day-of-month month day-of-week (0-6 or SUN-SAT, Sunday is 0); " +
		"fields take *, numbers, lists (1,15), ranges (1-5) and steps (*/10). When day-of-month and day-of-week " +
		"are both set, a day must match both.",
	"Leave timezone out to use this machine's time zone unless the user names another one.",
	"Tell the user the job's name, schedule and next run time after creating or changing it.",
}

var updateGuidelines = []string{
	"Use scheduled_job_update with status paused to stop a job for now and status active to start it again; " +
		"change only the fields the user asked to change.",
}

type runner func(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error)

func (t tools) definitions() []extension.ToolDefinition {
	return []extension.ToolDefinition{
		define("scheduled_job_list", "Scheduled Job List", "List the scheduled jobs of a project.",
			"Use scheduled_job_list to find a scheduled job's id before changing, running or reading it.",
			nil, t.runList),
		define("scheduled_job_create", "Scheduled Job Create",
			"Create a scheduled job that runs a prompt with the Yishan agent on a cron schedule.",
			"Use scheduled_job_create to run an agent prompt on a schedule.", createGuidelines, t.runCreate),
		define("scheduled_job_update", "Scheduled Job Update",
			"Change a scheduled job's name, prompt, schedule, model or timeout, or pause or resume it.",
			"Use scheduled_job_update to change, pause or resume a scheduled job.", updateGuidelines, t.runUpdate),
		define("scheduled_job_delete", "Scheduled Job Delete", "Delete a scheduled job and its run history.",
			"Use scheduled_job_delete when the user explicitly wants a scheduled job deleted.",
			[]string{"Only delete a scheduled job when the user asks to; to stop it for now, pause it instead."},
			t.runDelete),
		define("scheduled_job_run", "Scheduled Job Run", "Start one run of a scheduled job now.",
			"Use scheduled_job_run to run a scheduled job once now, for example to try it.",
			[]string{"scheduled_job_run starts the run in the background and returns at once; do not wait for it. " +
				"Read its outcome later with scheduled_job_runs."}, t.runRun),
		define("scheduled_job_runs", "Scheduled Job Runs",
			"List a scheduled job's recent runs, newest first, with each run's status, reply and error.",
			"Use scheduled_job_runs to see what a scheduled job's runs did or why they failed.", nil, t.runRuns),
	}
}

func define(
	name, label, description, snippet string, guidelines []string, run runner,
) extension.ToolDefinition {
	return extension.ToolDefinition{
		Name: name, Label: label, Description: description, PromptSnippet: snippet,
		PromptGuidelines: guidelines, Parameters: toolschema.Load(schemas, name),
		Execute: func(
			ctx context.Context, _ string, raw json.RawMessage, _ extension.AgentToolUpdateCallback,
		) (extension.AgentToolResult, error) {
			return run(ctx, raw)
		},
	}
}

// Definitions lists the tools the extension registers, as a settings page
// shows them; they are not for running.
func Definitions() []extension.ToolDefinition { return tools{}.definitions() }

// Tools are the scheduled job tools over backend, whose projectId defaults to
// projectID (a project's id, or a local folder workspace's id); with none,
// they ask for one.
func Tools(backend Backend, projectID string) []extension.ToolDefinition {
	return tools{backend: backend, projectID: projectID, timezone: LocalTimezone}.definitions()
}

// Guide is the tools' prompt snippets and guidelines, for a client that gets
// them as instructions instead of in its system prompt.
func Guide() string {
	var lines []string
	for _, definition := range Definitions() {
		lines = append(lines, definition.PromptSnippet)
		lines = append(lines, definition.PromptGuidelines...)
	}
	return "Scheduled jobs:\n- " + strings.Join(lines, "\n- ")
}
