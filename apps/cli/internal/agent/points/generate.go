package points

import (
	"context"
	"fmt"

	"github.com/rs/zerolog/log"
)

// minUserTurns is how many messages of the user a chat needs before it is
// read: a chat about one thing needs no list.
const minUserTurns = 2

// update reads what a chat added since its mark, asks the model what changed
// on the list, chunk by chunk, and saves each checked update with the mark
// past its chunk.
func (s *Service) update(ctx context.Context, chat Chat) error {
	cfg := s.config(ctx)
	if !cfg.Enabled || s.deps.Completer == nil {
		return nil
	}
	turns, err := s.deps.Transcripts.Turns(ctx, chat)
	if err != nil {
		return err
	}
	fresh := after(turns, chat.Mark)
	if len(fresh) == 0 || userTurns(turns) < minUserTurns {
		return nil
	}
	for _, part := range chunks(fresh) {
		if err := s.updateChunk(ctx, cfg, &chat, part); err != nil {
			return err
		}
	}
	if last := fresh[len(fresh)-1].ID; last != chat.Mark { // trailing tool calls
		chat.Mark, chat.ReadAt = last, s.deps.Now().UnixMilli()
		return s.deps.Store.SaveChat(ctx, chat)
	}
	return nil
}

// updateChunk applies one request's answer and moves the mark past part.
func (s *Service) updateChunk(ctx context.Context, cfg Config, chat *Chat, part []Turn) error {
	list, err := s.deps.Store.List(ctx, chat.SessionID)
	if err != nil {
		return err
	}
	b := newBatch(part, list, s.deps.Now().UnixMilli())
	answer, err := s.deps.Completer.Complete(ctx, cfg.Model, systemPrompt, b.request())
	if err != nil {
		return fmt.Errorf("ask the model: %w", err)
	}
	ops, err := parseOperations(answer)
	if err != nil {
		return err
	}
	rejected := b.apply(ops)
	if b.visible() > tidyAbove {
		s.tidy(ctx, cfg, b)
	}
	chat.Mark, chat.ReadAt = part[len(part)-1].ID, b.now
	if err := s.deps.Store.Apply(ctx, *chat, b.change()); err != nil {
		return err
	}
	log.Info().Str("session", chat.SessionID).Int("operations", len(ops)).Int("rejected", rejected).
		Int("points", b.visible()).Msg("points: list updated")
	s.publish(chat.SessionID)
	return nil
}

// tidy asks the model to merge points that are parts of one. A failed tidy
// leaves the list as the update made it.
func (s *Service) tidy(ctx context.Context, cfg Config, b *batch) {
	answer, err := s.deps.Completer.Complete(ctx, cfg.Model, tidyPrompt, "List:\n"+b.listing())
	if err == nil {
		var ops []operation
		if ops, err = parseOperations(answer); err == nil {
			merges := ops[:0]
			for _, op := range ops {
				if op.Op == "merge" {
					merges = append(merges, op)
				}
			}
			b.apply(merges)
			return
		}
	}
	log.Debug().Err(err).Msg("points: list not tidied")
}
