package app

import (
	"context"
	"math"
	"time"

	"github.com/rs/zerolog/log"

	agentkind "yishan/apps/cli/internal/agent/kind"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
	"yishan/apps/cli/internal/tokenusage"
	"yishan/apps/cli/internal/tokenusage/pricing"
	tokenusagestore "yishan/apps/cli/internal/tokenusage/store"
)

// messageUsageRecorder records the token usage the Yishan agent reports for
// each answer, so its usage needs no transcript scan and is attributed
// exactly to the session's workspace.
type messageUsageRecorder struct {
	usage      *tokenusagestore.Usage
	workspaces nativeagentsvc.WorkspaceResolver
}

func (r messageUsageRecorder) record(use nativeagentsvc.MessageUse) {
	if r.usage == nil {
		return
	}
	message := tokenusagestore.MessageUsage{
		SessionID: use.SessionID, EntryID: use.EntryID, Row: r.hourlyRow(use, time.Now().UTC()),
	}
	if err := r.usage.RecordMessage(context.Background(), message); err != nil {
		log.Warn().Err(err).Str("sessionId", use.SessionID).Msg("failed to record Yishan agent token usage")
	}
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
