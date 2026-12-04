package session

import (
	"context"
	"errors"
	"fmt"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

// Delivery says how a prompt is delivered relative to a running turn.
type Delivery string

const (
	// DeliveryAuto starts a turn when idle and steers the running turn otherwise.
	DeliveryAuto Delivery = ""
	// DeliverySteer queues the prompt before the next model call.
	DeliverySteer Delivery = "steer"
	// DeliveryFollowUp queues the prompt after the current turn finishes.
	DeliveryFollowUp Delivery = "followUp"
)

// Disposition is what happened to an accepted prompt.
type Disposition string

const (
	DispositionStarted Disposition = "started"
	DispositionQueued  Disposition = "queued"
	// DispositionHandled means a command or input handler consumed the prompt.
	DispositionHandled Disposition = "handled"
)

// Image is an image attached to a prompt.
type Image struct {
	Data     string // base64
	MimeType string
}

// PromptOptions configures one Prompt call.
type PromptOptions struct {
	Delivery Delivery
	Images   []Image
}

type promptOutcome struct {
	disposition Disposition
	err         error
}

// Prompt submits text and returns once the SDK accepted or rejected it; the
// turn itself runs in the background, bounded by the session's lifetime rather
// than ctx. ctx only bounds the wait for acceptance.
func (s *Session) Prompt(ctx context.Context, text string, opts PromptOptions) (Disposition, error) {
	if err := s.checkOpen(); err != nil {
		return "", err
	}
	outcome := make(chan promptOutcome, 1)
	go s.runPrompt(text, s.promptOptions(opts, outcome), outcome)
	select {
	case got := <-outcome:
		return got.disposition, got.err
	case <-ctx.Done():
		return "", ctx.Err()
	}
}

func (s *Session) promptOptions(opts PromptOptions, outcome chan<- promptOutcome) *coding.PromptOptions {
	behavior := extension.DeliverAs(opts.Delivery)
	if opts.Delivery == DeliveryAuto && s.inner.IsStreaming() {
		behavior = extension.DeliverAsSteer
	}
	images := make([]ai.ImageContent, 0, len(opts.Images))
	for _, image := range opts.Images {
		images = append(images, ai.ImageContent{Data: image.Data, MimeType: image.MimeType})
	}
	return &coding.PromptOptions{
		StreamingBehavior: behavior,
		Images:            images,
		PreflightResult: func(disposition coding.PromptDisposition) {
			sendOutcome(outcome, promptOutcome{disposition: Disposition(disposition)})
		},
	}
}

// runPrompt owns one turn. It exits when the SDK's Prompt returns: after the
// turn settles, or after Stop cancels runCtx. Errors raised after the prompt
// was accepted belong to the turn and surface on the session's events.
func (s *Session) runPrompt(text string, opts *coding.PromptOptions, outcome chan<- promptOutcome) {
	err := guard("prompt", func() error { return s.inner.Prompt(s.runCtx, text, opts) })
	if panicErr := asPanic(err); panicErr != nil {
		s.failure.CompareAndSwap(nil, panicErr)
	}
	if err == nil {
		// Accepted without a dispatch report: the SDK deferred it until the
		// running turn settles.
		sendOutcome(outcome, promptOutcome{disposition: DispositionQueued})
		return
	}
	sendOutcome(outcome, promptOutcome{err: err})
}

// sendOutcome reports the first outcome only; later ones are dropped.
func sendOutcome(outcome chan<- promptOutcome, got promptOutcome) {
	select {
	case outcome <- got:
	default:
	}
}

// Abort interrupts the running turn and waits until the session is idle, or
// until ctx ends, which returns ErrAbortTimeout. The session stays open.
func (s *Session) Abort(ctx context.Context) error {
	if err := s.checkOpen(); err != nil {
		return err
	}
	err := guard("abort", func() error { return s.inner.Abort(ctx) })
	if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) {
		return fmt.Errorf("%w: %w", ErrAbortTimeout, err)
	}
	return err
}

// Compact summarises older history now. A session too small to compact
// returns an error from the SDK.
func (s *Session) Compact(ctx context.Context, instructions string) (conversation.CompactionResult, error) {
	if err := s.checkOpen(); err != nil {
		return conversation.CompactionResult{}, err
	}
	var result *coding.CompactionResult
	err := guard("compact", func() (err error) {
		result, err = s.inner.Compact(ctx, instructions)
		return err
	})
	if err != nil {
		if isNothingToCompact(err) {
			return conversation.CompactionResult{}, fmt.Errorf("compact: %w: %s", ErrNothingToCompact, err.Error())
		}
		return conversation.CompactionResult{}, fmt.Errorf("compact: %w", err)
	}
	return conversation.CompactionResult{
		Summary:          result.Summary,
		FirstKeptEntryID: result.FirstKeptEntryID,
		TokensBefore:     result.TokensBefore,
	}, nil
}

// isNothingToCompact recognises the SDK's refusals of a manual compaction,
// which it reports only as these messages (pinned SDK version).
func isNothingToCompact(err error) bool {
	message := err.Error()
	return message == "Nothing to compact (session too small)" || message == "Already compacted"
}

// IsStreaming reports whether a turn is running.
func (s *Session) IsStreaming() bool { return s.inner.IsStreaming() }

// WaitForIdle blocks until the session has no running turn or ctx ends.
func (s *Session) WaitForIdle(ctx context.Context) error {
	if err := s.checkOpen(); err != nil {
		return err
	}
	return s.inner.WaitForIdle(ctx)
}
