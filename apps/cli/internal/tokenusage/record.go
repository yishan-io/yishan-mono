package tokenusage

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
