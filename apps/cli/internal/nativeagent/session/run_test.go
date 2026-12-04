package session

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/MichaelKinsy/PiG/ai"
)

func longReply(words int) ai.FauxResponseStep { return reply(strings.Repeat("word ", words)) }

func TestPromptReturnsWhenAcceptedNotWhenTurnEnds(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	session := f.open(t, "p", f.workspace(t, "p"), f.fauxModel(t, 200, longReply(2000)))
	defer session.Stop()
	disposition, err := session.Prompt(t.Context(), "go", PromptOptions{})
	mustNoErr(t, err)
	if disposition != DispositionStarted || !session.IsStreaming() {
		t.Fatalf("disposition=%q streaming=%v, want started while the turn runs", disposition, session.IsStreaming())
	}
}

func TestPromptWhileStreamingSteersAndFollowsUp(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	session := f.open(
		t,
		"q",
		f.workspace(t, "q"),
		f.fauxModel(t, 200, longReply(300), reply("steered"), reply("followed")),
	)
	defer session.Stop()
	_, err := session.Prompt(t.Context(), "start", PromptOptions{})
	mustNoErr(t, err)
	waitStreaming(t, session)
	for _, step := range []struct {
		text     string
		delivery Delivery
	}{{"steer: also X", DeliveryAuto}, {"then Y", DeliveryFollowUp}} {
		disposition, err := session.Prompt(t.Context(), step.text, PromptOptions{Delivery: step.delivery})
		mustNoErr(t, err)
		if disposition != DispositionQueued {
			t.Fatalf("%q disposition = %q, want queued", step.text, disposition)
		}
	}
	waitIdle(t, session)
	got := userTexts(session)
	if len(got) != 3 || !strings.Contains(got[1], "steer") || !strings.Contains(got[2], "then Y") {
		t.Fatalf("user messages = %q, want start, steer, follow-up in order", got)
	}
	if lastReply(session) != "followed" {
		t.Fatalf("last reply = %q", lastReply(session))
	}
}

func TestAbortStopsTheTurnAndKeepsTheSession(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	session := f.open(t, "a", f.workspace(t, "a"), f.fauxModel(t, 200, longReply(2000), reply("after abort")))
	defer session.Stop()
	_, err := session.Prompt(t.Context(), "go", PromptOptions{})
	mustNoErr(t, err)
	waitStreaming(t, session)
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	mustNoErr(t, session.Abort(ctx))
	messages := session.inner.Messages()
	if last := messages[len(messages)-1]; last.Assistant == nil || last.Assistant.StopReason != ai.StopReasonAborted {
		t.Fatalf("last message %+v, want an aborted assistant message", last)
	}
	promptAndWait(t, session, "continue")
	if lastReply(session) != "after abort" {
		t.Fatalf("session unusable after abort: %q", lastReply(session))
	}
}

func TestCompactSummarisesHistory(t *testing.T) {
	f := newFixture(t, fixtureOptions{settings: `{"compaction":{"keepRecentTokens":20,"reserveTokens":100}}`})
	var steps []ai.FauxResponseStep
	for i := range 4 {
		steps = append(steps, reply(fmt.Sprintf("reply %d %s", i, strings.Repeat("lorem ipsum ", 30))))
	}
	steps = append(steps, reply("## Summary\nthe summary"), reply("turn context"))
	session := f.open(t, "c", f.workspace(t, "c"), f.fauxModel(t, 0, steps...))
	defer session.Stop()
	for i := range 4 {
		promptAndWait(t, session, fmt.Sprintf("message %d %s", i, strings.Repeat("dolor sit ", 30)))
	}
	result, err := session.Compact(t.Context(), "")
	mustNoErr(t, err)
	if result.FirstKeptEntryID == "" || result.TokensBefore == 0 || !strings.Contains(result.Summary, "the summary") {
		t.Fatalf("compaction result %+v", result)
	}
}

func TestCompactOnTinySessionReportsNothingToCompact(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	session := f.open(t, "t", f.workspace(t, "t"), f.fauxModel(t, 0, reply("ok")))
	defer session.Stop()
	if _, err := session.Compact(t.Context(), ""); !errors.Is(err, ErrNothingToCompact) {
		t.Fatalf("compacting an empty session: %v, want ErrNothingToCompact", err)
	}
}

func TestOperationsAfterStopReturnErrSessionClosed(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	session := f.open(t, "z", f.workspace(t, "z"), f.fauxModel(t, 0, reply("ok")))
	session.Stop()
	if _, err := session.Prompt(t.Context(), "x", PromptOptions{}); !errors.Is(err, ErrSessionClosed) {
		t.Fatalf("prompt: %v", err)
	}
	if err := session.Abort(t.Context()); !errors.Is(err, ErrSessionClosed) {
		t.Fatalf("abort: %v", err)
	}
	if _, err := session.Compact(t.Context(), ""); !errors.Is(err, ErrSessionClosed) {
		t.Fatalf("compact: %v", err)
	}
}
