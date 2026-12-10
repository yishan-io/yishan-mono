package claudestream

import (
	"yishan/apps/cli/internal/nativeagent/conversation"
)

// compaction tracks a context compaction: `system/status` compacting starts
// it, `system/compact_boundary` gives its token counts, and the synthetic
// user line after the boundary holds its summary.
type compaction struct {
	// manual is set by MarkCompacting: the host sent /compact. Its turn is not
	// a run, and its result ends it.
	manual bool
	active bool
	reason string
	// ending is the end waiting for the summary line.
	ending *conversation.EventCompactionEnd
}

// MarkCompacting records that the host sent /compact.
func (t *Translator) MarkCompacting() { t.compact = compaction{manual: true} }

// Compacting says a compaction the host asked for has not ended.
func (t *Translator) Compacting() bool { return t.compact.manual }

// Busy says a turn, a requested compaction or a background task is in
// progress; the process must not be reaped.
func (t *Translator) Busy() bool { return t.running || t.compact.manual || t.subs.background > 0 }

func (t *Translator) handleStatus(l line) []conversation.Event {
	switch {
	case l.Status != nil && *l.Status == "compacting":
		return t.compactionStart()
	case l.CompactResult != "" && l.CompactResult != "success" && t.compact.active:
		message := l.CompactError
		if message == "" {
			message = "Claude Code could not compact the conversation (" + l.CompactResult + ")"
		}
		return t.compactionEnd(conversation.EventCompactionEnd{Reason: t.compact.reason, ErrorMessage: message})
	}
	return nil
}

func (t *Translator) compactionStart() []conversation.Event {
	if t.compact.active {
		return nil
	}
	t.compact.active, t.compact.reason = true, "threshold"
	if t.compact.manual {
		t.compact.reason = "manual"
	}
	return []conversation.Event{conversation.EventCompactionStart{Reason: t.compact.reason}}
}

// compactionBoundary holds the end until the summary arrives.
func (t *Translator) compactionBoundary(l line) []conversation.Event {
	out := t.compactionStart()
	result := &conversation.CompactionResult{}
	if l.CompactMetadata != nil {
		result.TokensBefore = l.CompactMetadata.PreTokens
	}
	t.compact.ending = &conversation.EventCompactionEnd{Reason: t.compact.reason, Result: result}
	return out
}

// compactionSummary ends a compaction with the summary line's text; it
// reports false for a line that is not one.
func (t *Translator) compactionSummary(l line) ([]conversation.Event, bool) {
	if t.compact.ending == nil || !l.IsSynthetic || l.Message == nil {
		return nil, false
	}
	end := *t.compact.ending
	result := *end.Result
	result.Summary = conversation.TextOf(&conversation.Message{Content: toBlocks(blocks(l.Message.Content))})
	end.Result = &result
	return t.compactionEnd(end), true
}

func (t *Translator) compactionEnd(end conversation.EventCompactionEnd) []conversation.Event {
	t.compact.active, t.compact.ending = false, nil
	return []conversation.Event{end}
}

// finishCompaction ends a compaction the host asked for at its result: a
// compaction still open ends with what it has.
func (t *Translator) finishCompaction(l line) []conversation.Event {
	var out []conversation.Event
	switch {
	case t.compact.ending != nil:
		out = t.compactionEnd(*t.compact.ending)
	case t.compact.active || l.IsError:
		message := "Claude Code ended the compaction without a result"
		if l.IsError {
			message = errorText(l)
		}
		if !t.compact.active {
			out = t.compactionStart()
		}
		out = append(out, t.compactionEnd(conversation.EventCompactionEnd{
			Reason: t.compact.reason, ErrorMessage: message,
		})...)
	}
	t.countResult(l)
	t.compact = compaction{}
	return out
}
