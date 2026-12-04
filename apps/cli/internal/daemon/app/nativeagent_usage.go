package app

import (
	"context"
	"math"
	"sync"
	"time"

	"github.com/rs/zerolog/log"

	agentkind "yishan/apps/cli/internal/agent/kind"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
	"yishan/apps/cli/internal/tokenusage"
	"yishan/apps/cli/internal/tokenusage/pricing"
	tokenusagestore "yishan/apps/cli/internal/tokenusage/store"
)

const (
	// usageFlushInterval bounds how long the usage of a long run waits in memory.
	usageFlushInterval = 30 * time.Second
	// usagePruneInterval spaces out forgetting expired messages.
	usagePruneInterval = time.Hour
)

// usageBatcher records the token usage the Yishan agent reports for each
// answer, so its usage needs no transcript scan and is attributed exactly to
// the session's workspace. Answers wait in memory and are written together
// when a run ends, at the latest every usageFlushInterval, and when the
// daemon stops; a crash loses at most what waits.
type usageBatcher struct {
	recorder messageUsageRecorder
	usage    *tokenusagestore.Usage

	mu      sync.Mutex
	pending []tokenusagestore.MessageUsage
	flushes chan struct{}
	stopped chan struct{}
}

func newUsageBatcher(usage *tokenusagestore.Usage, workspaces nativeagentsvc.WorkspaceResolver) *usageBatcher {
	return &usageBatcher{
		recorder: messageUsageRecorder{workspaces: workspaces}, usage: usage,
		flushes: make(chan struct{}, 1), stopped: make(chan struct{}),
	}
}

// add keeps an answer's usage until the next write. Its workspace is looked
// up now, while it is open.
func (b *usageBatcher) add(use nativeagentsvc.MessageUse) {
	message := tokenusagestore.MessageUsage{
		SessionID: use.SessionID, EntryID: use.EntryID, Row: b.recorder.hourlyRow(use, time.Now().UTC()),
	}
	b.mu.Lock()
	b.pending = append(b.pending, message)
	b.mu.Unlock()
}

// flushSoon asks for a write without waiting for it.
func (b *usageBatcher) flushSoon() {
	select {
	case b.flushes <- struct{}{}:
	default:
	}
}

// run writes the waiting usage until ctx ends, then writes the rest.
func (b *usageBatcher) run(ctx context.Context) {
	defer close(b.stopped)
	flushTicker := time.NewTicker(usageFlushInterval)
	defer flushTicker.Stop()
	pruneTicker := time.NewTicker(usagePruneInterval)
	defer pruneTicker.Stop()
	b.prune()
	for {
		select {
		case <-ctx.Done():
			b.flush()
			return
		case <-b.flushes:
			b.flush()
		case <-flushTicker.C:
			b.flush()
		case <-pruneTicker.C:
			b.prune()
		}
	}
}

func (b *usageBatcher) flush() {
	b.mu.Lock()
	pending := b.pending
	b.pending = nil
	b.mu.Unlock()
	if err := b.usage.RecordMessages(context.Background(), pending); err != nil {
		log.Warn().Err(err).Int("answers", len(pending)).Msg("failed to record Yishan agent token usage")
	}
}

func (b *usageBatcher) prune() {
	if err := b.usage.PruneMessages(context.Background(), time.Now().UTC()); err != nil {
		log.Warn().Err(err).Msg("failed to prune Yishan agent token usage")
	}
}

// messageUsageRecorder turns an answer's usage into a row of its hour.
type messageUsageRecorder struct {
	workspaces nativeagentsvc.WorkspaceResolver
}

// hourlyRow is the message's usage as a row of its hour. Input tokens include
// the cached ones, as in the rows scanned from transcripts.
func (r messageUsageRecorder) hourlyRow(use nativeagentsvc.MessageUse, now time.Time) tokenusage.HourlyUsageRow {
	usage := use.Usage
	row := tokenusage.HourlyUsageRow{
		WorkspaceID: use.WorkspaceID, AgentKind: agentkind.Yishan, Model: use.Model, ModelNormalized: use.Model,
		BucketStartHourUTC: use.At.UTC().Truncate(time.Hour).UnixMilli(),
		InputTokens:        int64(usage.Input + usage.CacheRead + usage.CacheWrite),
		OutputTokens:       int64(usage.Output), CachedInputTokens: int64(usage.CacheRead),
		CachedWriteTokens: int64(usage.CacheWrite), TotalTokens: int64(usage.TotalTokens),
		CostSource: tokenusage.CostSourceUnknown, EventCount: 1, ToolCallCount: int64(use.ToolCalls),
		AttributionConfidence: tokenusage.AttributionExact, ScannerSourceKind: tokenusage.SourceKindAPI,
		ScannerSourceID: agentkind.Yishan, IngestedAt: now.UnixMilli(), UpdatedAt: now.UnixMilli(),
	}
	if use.StartsTurn {
		row.TurnCount = 1
	}
	if usage.CostUSD != nil {
		row.TotalCostMicrosUSD = int64(math.Round(*usage.CostUSD * pricing.MicrosPerUSD))
		row.CostSource = tokenusage.CostSourceDirect
	}
	if ws, err := r.workspaces.GetWorkspace(use.WorkspaceID); err == nil {
		row.ProjectID, row.WorkspacePath, row.OrganizationID = ws.ProjectID, ws.Path, ws.OrgID
	}
	return row
}
