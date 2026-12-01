package tokenusage

import "time"

// AttributionConfidence records how confidently a scanned usage row was associated with a workspace.
type AttributionConfidence string

// ScannerSourceKind identifies the scanner's source format or a multi-source aggregate.
type ScannerSourceKind string

// CostSource identifies whether a row's cost was direct, estimated, or unknown.
type CostSource string

// RetentionWindow is how long hourly usage rows are retained locally.
const RetentionWindow = 90 * 24 * time.Hour

const (
	CostSourceUnknown   CostSource = "unknown"
	CostSourceEstimated CostSource = "estimated"
	CostSourceDirect    CostSource = "direct"
)

// HourlyUsageRow is one token-usage aggregate for a workspace, model, agent, and UTC hour.
type HourlyUsageRow struct {
	ProjectID             string
	WorkspaceID           string
	WorkspacePath         string
	OrganizationID        string
	AgentKind             string
	Model                 string
	ModelNormalized       string
	BucketStartHourUTC    int64
	InputTokens           int64
	OutputTokens          int64
	CachedInputTokens     int64
	CachedWriteTokens     int64
	ReasoningTokens       int64
	TotalTokens           int64
	TotalCostMicrosUSD    int64
	CostSource            CostSource
	EventCount            int64
	SessionCount          int64
	TurnCount             int64
	ToolCallCount         int64
	AttributionConfidence AttributionConfidence
	ScannerSourceKind     ScannerSourceKind
	ScannerSourceID       string
	IngestedAt            int64
	RunID                 string
	UpdatedAt             int64
}

// CostEstimator computes estimated cost for one hourly row.
type CostEstimator func(row HourlyUsageRow) int64

// CostBackfillOptions controls which rows the store recalculates.
type CostBackfillOptions struct {
	RecomputeEstimated bool
}

const (
	AttributionExact           AttributionConfidence = "exact"
	AttributionPrefixMatch     AttributionConfidence = "prefix_match"
	AttributionFallbackUnknown AttributionConfidence = "fallback_unknown"
)

const (
	SourceKindJSONL  ScannerSourceKind = "jsonl"
	SourceKindSQLite ScannerSourceKind = "sqlite"
	SourceKindAPI    ScannerSourceKind = "api"
)

// WorktreeRef is the workspace identity a usage event is attributed to.
type WorktreeRef struct {
	ProjectID     string
	WorkspaceID   string
	WorkspacePath string
}

// NormalizedCostSource returns the canonical cost source value (empty maps to
// unknown).
func NormalizedCostSource(source CostSource) CostSource {
	if source == "" {
		return CostSourceUnknown
	}
	return source
}

// CostSourcePriority orders cost sources so accumulation keeps the most
// trustworthy value (direct > estimated > unknown).
func CostSourcePriority(source CostSource) int {
	switch NormalizedCostSource(source) {
	case CostSourceDirect:
		return 3
	case CostSourceEstimated:
		return 2
	default:
		return 1
	}
}

// Collector is the token-usage collector contract the composition root and RPC
// layer use: startup scan, immediate scans, recovery scans, and close.
type Collector interface {
	StartStartupScan()
	ScanNow(source string)
	Trigger(agentKind string, source string)
	RequestRecentRecoveryScan(source string)
	Close()
}
