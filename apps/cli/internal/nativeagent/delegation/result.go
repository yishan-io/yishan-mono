package delegation

import (
	"strings"
	"unicode/utf8"

	"github.com/MichaelKinsy/PiG/ai"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

// summaryRunes bounds the summary a finish record keeps; the whole reply
// stays in the child's transcript and goes back to the parent.
const summaryRunes = 500

// Result is how a run ended and what the child answered.
type Result struct {
	Finish
	// Text is the child's final reply, or what went wrong.
	Text string
	// Forced is set when the child ignored cancellation and was dropped.
	Forced bool
}

// outcome is what a run produced before it is judged.
type outcome struct {
	// stopped is why the run was stopped; empty when it ran to its end.
	stopped Cause
	// limit says which limit stopped it, for a timeout.
	limit string
	// err is a failure to start or to prompt the child.
	err error
	// final is the child's last assistant message, from its events.
	final *conversation.Message
	// forced is set when stopping the child had to drop a stuck turn.
	forced bool
}

// judge decides the run's result. A run completes only when the child's last
// reply ended normally with text; a provider error, a cut-off reply or no
// reply fails it, and so does a limit. A stop cancels it; a stop the child
// ignored is recorded as forced.
func judge(runID string, out outcome) Result {
	result := Result{Finish: Finish{RunID: runID}, Forced: out.forced}
	text := finalText(out.final)
	switch {
	case out.stopped == CauseTimeout:
		result.Status, result.Cause, result.Text = StatusFailed, CauseTimeout, out.limit
	case out.stopped != "":
		result.Status, result.Cause, result.Text = StatusCancelled, out.stopped, "The run was stopped."
		if out.forced {
			result.Cause = CauseForced
		}
	case out.err != nil:
		result.Status, result.Text = StatusFailed, out.err.Error()
	default:
		result.Status, result.Text = judgeReply(out.final, text)
	}
	result.Summary = summarize(result.Text)
	return result
}

func judgeReply(final *conversation.Message, text string) (Status, string) {
	switch {
	case final == nil:
		return StatusFailed, "The subagent ended without replying."
	case final.StopReason == string(ai.StopReasonError):
		if final.ErrorMessage != "" {
			return StatusFailed, final.ErrorMessage
		}
		return StatusFailed, "The model provider failed."
	case final.StopReason == string(ai.StopReasonLength):
		return StatusFailed, "The reply was cut off at the output limit:\n\n" + text
	case final.StopReason != string(ai.StopReasonStop) || strings.TrimSpace(text) == "":
		return StatusFailed, "The subagent ended without a final reply."
	}
	return StatusCompleted, text
}

// finalText is the text of the message's text blocks.
func finalText(message *conversation.Message) string {
	if message == nil {
		return ""
	}
	var parts []string
	for _, block := range message.Content {
		if block.Kind == conversation.BlockText && block.Text != "" {
			parts = append(parts, block.Text)
		}
	}
	return strings.TrimSpace(strings.Join(parts, "\n"))
}

// summarize keeps the start of text, cut at a rune boundary.
func summarize(text string) string {
	if utf8.RuneCountInString(text) <= summaryRunes {
		return text
	}
	runes := []rune(text)
	return strings.TrimSpace(string(runes[:summaryRunes])) + "…"
}
