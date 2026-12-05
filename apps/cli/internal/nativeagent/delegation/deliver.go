package delegation

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/nativeagent/session"
)

// ResultMessageType is the custom message that brings a background run's
// result back to its parent.
const ResultMessageType = "subagent_result"

// StartBackground starts a run the user asked for (/agent), in the
// background: its result comes back to parent as a background Agent call's
// does.
func (r *Runner) StartBackground(parent *session.Session, roleName, prompt string) (*Handle, error) {
	return r.startBackground(parentRequest(parent, roleName, prompt))
}

// ContinueBackground gives the subagent of a finished run a follow-up task
// the user asked for, in the background, like StartBackground.
func (r *Runner) ContinueBackground(parent *session.Session, runID, prompt string) (*Handle, error) {
	req := parentRequest(parent, "", prompt)
	req.Continue = runID
	return r.startBackground(req)
}

func (r *Runner) startBackground(req Request) (*Handle, error) {
	req.Background = true
	handle, err := r.Start(req)
	if err != nil {
		return nil, err
	}
	go deliver(req.Parent, handle)
	return handle, nil
}

// parentRequest asks for a run that works where its parent does.
func parentRequest(parent *session.Session, roleName, prompt string) Request {
	sc := parent.Scope()
	return Request{
		Parent: parent, CWD: sc.CWD, WorkspaceID: sc.WorkspaceID, Scope: sc, Role: roleName, Prompt: prompt,
	}
}

// deliver waits for a background run and brings its result to the parent:
// it wakes the parent for it, except for a cancelled run, which only joins
// the parent's context. A parent that closed gets nothing; its runs were
// stopped with it.
func deliver(parent *session.Session, handle *Handle) {
	result := handle.Wait(context.Background())
	start := handle.run.start
	message := session.Message{
		Type:    ResultMessageType,
		Content: resultMessage(start, result),
		Details: toolDetails{
			RunID: start.RunID, ChildSessionID: start.ChildSessionID, Role: start.Role, Background: true,
			Status: result.Status, Cause: result.Cause, Usage: result.Usage,
		},
	}
	err := parent.Deliver(message, result.Status != StatusCancelled)
	if err != nil && !errors.Is(err, session.ErrSessionClosed) {
		log.Warn().Err(err).Str("runId", start.RunID).Msg("ys delegation: could not deliver a run's result")
	}
}

// resultMessage is the result as the parent's model reads it.
func resultMessage(start Start, result Result) string {
	return fmt.Sprintf("<subagent_result role=\"%s\" run=\"%s\" status=\"%s\">\n%s\n</subagent_result>",
		escapeAttribute(start.Role), escapeAttribute(start.RunID), result.Status,
		escapeText(resultText(start.Role, result)))
}

var (
	textEscaper      = strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;")
	attributeEscaper = strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", `"`, "&quot;", "'", "&apos;")
)

func escapeText(text string) string { return textEscaper.Replace(text) }

func escapeAttribute(text string) string { return attributeEscaper.Replace(text) }
