package automation

import (
	"slices"

	"yishan/apps/cli/internal/automation/sources/github"
	"yishan/apps/cli/internal/automation/sources/webhook"
	"yishan/apps/cli/internal/eventhub"
)

// Filters are the hub's filters by trigger source.
var Filters = map[string]eventhub.FilterFunc{webhook.Source: webhook.Matches, github.Source: github.Matches}

// triggerTypes is the trigger catalog. Every event also has source, type
// and subject, which are not listed.
var triggerTypes = append([]TriggerType{{
	Source: eventhub.SourceSchedule, Type: eventhub.TypeScheduleDue,
	Variables: []Variable{{
		Name:        "event.occurredAt",
		Description: "When the run was due (manual and test runs: when they were started), UTC, ISO 8601.",
	}},
}, {
	Source: webhook.Source, Type: webhook.Type,
	Variables: []Variable{
		{Name: "event.body", Description: "The request body (its first 32 KiB), quoted as untrusted data in prompts."},
		{Name: "event.type", Description: "The event type: \"type\" in the JSON body."},
		{Name: "event.contentType", Description: "The content type of the request body."},
		{Name: "event.hook", Description: "The label of the webhook that received the request."},
		{Name: "event.occurredAt", Description: "When the request was received, UTC, ISO 8601."},
	},
}}, gitHubTriggerTypes()...)

// gitHubTriggerTypes lists the GitHub events and the payload fields each has
// (see eventOf in sources/github). Labels can be filtered but are a list, so
// they are not a variable.
func gitHubTriggerTypes() []TriggerType {
	pullRequest := append(numberAndTitle("pull request"),
		Variable{Name: "event.branch", Description: "The branch of the pull request."},
		Variable{Name: "event.baseBranch", Description: "The branch the pull request goes into."},
	)
	issue := numberAndTitle("issue")
	return []TriggerType{
		gitHubType(github.TypePROpened, pullRequest, textOf("pull request")),
		gitHubType(github.TypePRMerged, pullRequest, textOf("pull request")),
		gitHubType(github.TypeReviewSubmitted, pullRequest, textOf("review"), []Variable{
			{Name: "event.state", Description: "The verdict: approved, changes_requested or commented."},
		}),
		gitHubType(github.TypeReviewComment, pullRequest, textOf("comment"), []Variable{
			{Name: "event.path", Description: "The file the comment is on."},
			{Name: "event.line", Description: "The line the comment is on; 0 for the whole file."},
		}),
		gitHubType(github.TypeCommentCreated, numberAndTitle("pull request or issue"), textOf("comment"), []Variable{
			{Name: "event.isPullRequest", Description: "true for a comment on a pull request, false on an issue."},
		}),
		gitHubType(github.TypeIssueOpened, issue, textOf("issue")),
		gitHubType(github.TypeIssueLabeled, issue, textOf("issue"), []Variable{
			{Name: "event.label", Description: "The label that was added."},
		}),
		gitHubType(github.TypeCIFailed, failedRunVariables),
	}
}

// gitHubType is a GitHub event with its own variables and those every one has.
func gitHubType(eventType string, variables ...[]Variable) TriggerType {
	return TriggerType{Source: github.Source, Type: eventType, Variables: append(slices.Concat(variables...),
		Variable{Name: "event.repo", Description: "The repository, as owner/name."},
		Variable{Name: "event.sender", Description: "The GitHub user who caused the event."},
		Variable{Name: "event.occurredAt", Description: "When the event was received, UTC, ISO 8601."},
	)}
}

func numberAndTitle(what string) []Variable {
	return []Variable{
		{Name: "event.number", Description: "The number of the " + what + "."},
		{Name: "event.title", Description: "The title of the " + what + "."},
	}
}

func textOf(what string) []Variable {
	return []Variable{
		{Name: "event.url", Description: "The link to the " + what + "."},
		{Name: "event.body", Description: "The text of the " + what +
			" (its first 32 KiB), quoted as untrusted data in prompts."},
		{Name: "event.author", Description: "The GitHub user who wrote the " + what + "."},
	}
}

var failedRunVariables = []Variable{
	{Name: "event.workflow", Description: "The name of the workflow."},
	{Name: "event.title", Description: "The title of the workflow run."},
	{Name: "event.url", Description: "The link to the workflow run."},
	{Name: "event.branch", Description: "The branch the workflow ran on."},
	{Name: "event.commit", Description: "The commit the workflow ran on."},
	{Name: "event.number", Description: "The number of the branch's pull request; 0 without one."},
	{Name: "event.author", Description: "The GitHub user who started the workflow run."},
}
