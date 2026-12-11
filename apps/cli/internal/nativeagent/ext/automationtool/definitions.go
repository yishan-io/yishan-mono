package automationtool

import (
	"context"
	"embed"
	"encoding/json"
	"strings"

	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/nativeagent/toolschema"
)

// schemas holds the tools' input schemas, one formatted JSON file per tool.
//
//go:embed schemas/*.json
var schemas embed.FS

var createGuidelines = []string{
	"Use automation_create when the user wants an agent prompt to run on a schedule. Each run is a new, " +
		"unattended Yishan agent session in the project's primary workspace: nobody can " +
		"answer questions and it does not see this conversation, so write a self-contained prompt that says " +
		"what to do and what to report.",
	"automation_create makes schedule triggers only; webhook triggers are set up in the desktop app. " +
		"cronExpression has five fields: minute hour day-of-month month " +
		"day-of-week (0-6 or SUN-SAT, Sunday is 0); fields take *, numbers, lists (1,15), ranges (1-5) and " +
		"steps (*/10). When day-of-month and day-of-week are both set, a day must match both.",
	"Leave timezone out to use this machine's time zone unless the user names another one. catchUp \"latest\" " +
		"runs a missed occurrence once after the computer was off; the default \"none\" skips it.",
	"The prompt may use {{event.occurredAt}}, the time the run was due.",
	"Tell the user the automation's name, schedule and next run time after creating or changing it.",
}

var updateGuidelines = []string{
	"Use automation_update with status paused to stop an automation for now and status active to start it " +
		"again; change only the fields the user asked to change.",
}

type runner func(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error)

func (t tools) definitions() []extension.ToolDefinition {
	return []extension.ToolDefinition{
		define("automation_list", "Automation List", "List the automations of a project.",
			"Use automation_list to find an automation's id before changing, running or reading it.",
			nil, t.runList),
		define("automation_create", "Automation Create",
			"Create an automation that runs a prompt with the Yishan agent on a cron schedule.",
			"Use automation_create to run an agent prompt on a schedule.", createGuidelines, t.runCreate),
		define("automation_update", "Automation Update",
			"Change an automation's name, schedule, prompt, model or timeout, or pause or resume it.",
			"Use automation_update to change, pause or resume an automation.", updateGuidelines, t.runUpdate),
		define("automation_delete", "Automation Delete", "Delete an automation and its run history.",
			"Use automation_delete when the user explicitly wants an automation deleted.",
			[]string{"Only delete an automation when the user asks to; to stop it for now, pause it instead."},
			t.runDelete),
		define("automation_run", "Automation Run",
			"Start one run of an automation now, or test it by replaying the event of an earlier run.",
			"Use automation_run to run an automation once now, for example to try it.",
			[]string{"automation_run starts the run in the background and returns at once; do not wait for it. " +
				"Read its outcome later with automation_runs."}, t.runRun),
		define("automation_runs", "Automation Runs",
			"List an automation's recent runs, newest first, with each run's event, status, prompt, reply and error.",
			"Use automation_runs to see what an automation's runs did, why they failed or were skipped.",
			nil, t.runRuns),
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

// Tools are the automation tools over backend, whose projectId defaults to
// projectID; with none, they ask for one.
func Tools(backend Backend, projectID string) []extension.ToolDefinition {
	return tools{backend: backend, projectID: projectID, timezone: automation.LocalTimezone}.definitions()
}

// Guide is the tools' prompt snippets and guidelines, for a client that gets
// them as instructions instead of in its system prompt.
func Guide() string {
	var lines []string
	for _, definition := range Definitions() {
		lines = append(lines, definition.PromptSnippet)
		lines = append(lines, definition.PromptGuidelines...)
	}
	return "Automations:\n- " + strings.Join(lines, "\n- ")
}
