package service

import (
	"context"
	"errors"
	"sync"
	"time"

	"github.com/rs/zerolog/log"
)

// suggestionTimeout bounds the request for one prompt suggestion.
const suggestionTimeout = time.Minute

// promptSuggester offers the user's likely next prompt after each run of a ys
// chat, while the setting is on. A new run, or the chat closing, cancels the
// request, and an answer that comes after a newer run is dropped.
type promptSuggester struct {
	enabled func() bool
	suggest func(ctx context.Context) (string, error)
	events  *eventLog
	ui      *uiPort

	mu sync.Mutex
	// run counts the runs that started; a suggestion is for the run it saw.
	run    uint64
	cancel context.CancelFunc
	closed bool
}

// observe starts a suggestion when a run settled and drops it when the next
// one starts. It runs on the appending goroutine and does not block.
func (p *promptSuggester) observe(envelope SessionEventEnvelope) {
	switch envelope.Event.(type) {
	case AgentStartEvent:
		p.drop(false)
	case AgentSettledEvent:
		p.start()
	}
}

// start asks for a suggestion unless nobody would see it: the setting is off,
// no client watches the chat, or a question waits for the user.
func (p *promptSuggester) start() {
	if p.enabled == nil || !p.enabled() || !p.events.watched() || p.ui.hasPending() {
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.closed {
		return
	}
	if p.cancel != nil {
		p.cancel()
	}
	ctx, cancel := context.WithTimeout(context.Background(), suggestionTimeout)
	p.cancel = cancel
	go p.offer(ctx, cancel, p.run)
}

func (p *promptSuggester) offer(ctx context.Context, cancel context.CancelFunc, run uint64) {
	defer cancel()
	suggestion, err := p.suggest(ctx)
	if err != nil {
		if !errors.Is(err, context.Canceled) {
			log.Debug().Err(err).Str("sessionId", p.events.sessionID).Msg("prompt suggestion failed")
		}
		return
	}
	if suggestion == "" || !p.current(run) {
		return
	}
	p.events.append(PromptSuggestionEvent{Suggestion: suggestion})
}

// current reports whether run is still the last one and the chat is open.
func (p *promptSuggester) current(run uint64) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	return !p.closed && p.run == run
}

// drop cancels the suggestion being asked for; closed ends the suggester.
func (p *promptSuggester) drop(closed bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.run++
	p.closed = p.closed || closed
	if p.cancel != nil {
		p.cancel()
		p.cancel = nil
	}
}

// withSuggesterClosed also ends suggester when the chat stops listening.
func withSuggesterClosed(unsubscribe func(), suggester *promptSuggester) func() {
	return func() {
		suggester.drop(true)
		unsubscribe()
	}
}
