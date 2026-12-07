package pr

import (
	"fmt"
	"strings"

	"yishan/apps/cli/internal/github"
)

// checksInstructions tell the agent to fix the failures and push.
const checksInstructions = "Find the cause of each failure below and fix it in this workspace, run the failing " +
	"checks locally where you can, then commit and push. If a failure does not come from this change (a flaky " +
	"test, a CI outage), say so instead of changing code. Do not skip, delete or weaken tests or checks to make " +
	"them pass."

// autoFixNote opens the failed checks Yishan hands to the agent by itself.
const autoFixNote = "Yishan sent this by itself: the checks of the pull request you opened failed. It does so " +
	"once; if your fix fails too, the user takes over.\n\n"

// ChecksPrompt is the failed checks of a pull request as a prompt for the
// agent: each failure with the end of its log, and to fix and push.
func ChecksPrompt(feedback github.PullRequestFeedback) string {
	var text strings.Builder
	writePromptHeader(&text, "Failed checks", feedback)
	if len(feedback.FailedChecks) == 0 {
		text.WriteString("\nNo check of the head commit failed.\n")
		return text.String()
	}
	if feedback.HeadSHA != "" {
		fmt.Fprintf(&text, "The checks ran on commit %s.\n", feedback.HeadSHA)
	}
	text.WriteString("\n" + checksInstructions + "\n")
	for _, check := range feedback.FailedChecks {
		writeFailedCheck(&text, check)
	}
	return text.String()
}

// AutoFixPrompt is ChecksPrompt for the failed checks Yishan hands to the
// agent without the user.
func AutoFixPrompt(feedback github.PullRequestFeedback) string {
	return autoFixNote + ChecksPrompt(feedback)
}

func writeFailedCheck(text *strings.Builder, check github.FailedCheck) {
	name := check.Name
	if check.Workflow != "" {
		name = check.Workflow + " / " + check.Name
	}
	fmt.Fprintf(text, "\n## %s: %s\n", name, strings.ToLower(check.Conclusion))
	writeLink(text, check.URL)
	if check.Description != "" {
		text.WriteString(check.Description + "\n")
	}
	switch {
	case check.Log != "":
		fence := fenceFor(check.Log)
		text.WriteString("End of the log:\n" + fence + "\n" + check.Log + "\n" + fence + "\n")
	case check.LogError != "":
		text.WriteString("The log could not be read (" + check.LogError + "); open the link above.\n")
	case check.JobID == 0:
		text.WriteString("This check runs outside GitHub Actions; its log is behind the link above.\n")
	}
}
