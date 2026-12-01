package store

import (
	"fmt"

	"yishan/apps/cli/internal/tokenusage"
)

const scannerSourceKindAggregate tokenusage.ScannerSourceKind = "aggregate"

func shouldPreferExistingCost(existingRow, nextRow tokenusage.HourlyUsageRow) bool {
	existingPriority := tokenusage.CostSourcePriority(existingRow.CostSource)
	nextPriority := tokenusage.CostSourcePriority(nextRow.CostSource)
	if existingPriority != nextPriority {
		return existingPriority > nextPriority
	}
	if existingRow.TotalCostMicrosUSD == nextRow.TotalCostMicrosUSD {
		return false
	}
	switch tokenusage.NormalizedCostSource(existingRow.CostSource) {
	case tokenusage.CostSourceDirect:
		return false
	case tokenusage.CostSourceEstimated:
		return nextRow.TotalCostMicrosUSD == 0 && existingRow.TotalCostMicrosUSD > 0
	default:
		return existingRow.TotalCostMicrosUSD > nextRow.TotalCostMicrosUSD
	}
}

// RowKey returns the natural composite key for an hourly usage row.
func RowKey(row tokenusage.HourlyUsageRow) string {
	return row.ProjectID + "\x00" + row.WorkspaceID + "\x00" + row.AgentKind + "\x00" +
		row.ModelNormalized + "\x00" + fmt.Sprintf("%d", row.BucketStartHourUTC)
}

// AggregateScanned sums records with the same persisted hourly key.
func AggregateScanned(rows []tokenusage.HourlyUsageRow) []tokenusage.HourlyUsageRow {
	rowsByKey := make(map[string]tokenusage.HourlyUsageRow, len(rows))
	for _, row := range rows {
		key := RowKey(row)
		existingRow, hasExisting := rowsByKey[key]
		if !hasExisting {
			rowsByKey[key] = row
			continue
		}
		rowsByKey[key] = sumScannedHourlyUsageRows(existingRow, row)
	}
	aggregatedRows := make([]tokenusage.HourlyUsageRow, 0, len(rowsByKey))
	for _, row := range rowsByKey {
		aggregatedRows = append(aggregatedRows, row)
	}
	return aggregatedRows
}

func sumScannedHourlyUsageRows(aggregateRow, scannedRow tokenusage.HourlyUsageRow) tokenusage.HourlyUsageRow {
	aggregateRow.InputTokens += scannedRow.InputTokens
	aggregateRow.OutputTokens += scannedRow.OutputTokens
	aggregateRow.CachedInputTokens += scannedRow.CachedInputTokens
	aggregateRow.CachedWriteTokens += scannedRow.CachedWriteTokens
	aggregateRow.ReasoningTokens += scannedRow.ReasoningTokens
	aggregateRow.TotalTokens += scannedRow.TotalTokens
	aggregateRow.TotalCostMicrosUSD += scannedRow.TotalCostMicrosUSD
	aggregateRow.EventCount += scannedRow.EventCount
	aggregateRow.SessionCount += scannedRow.SessionCount
	aggregateRow.TurnCount += scannedRow.TurnCount
	aggregateRow.ToolCallCount += scannedRow.ToolCallCount
	if tokenusage.CostSourcePriority(scannedRow.CostSource) > tokenusage.CostSourcePriority(aggregateRow.CostSource) {
		aggregateRow.CostSource = scannedRow.CostSource
	}
	aggregateRow.ScannerSourceKind = scannerSourceKindAggregate
	aggregateRow.ScannerSourceID = ""
	return aggregateRow
}

// MergeRow merges a scanned row into an existing row, keeping the existing
// row when it has higher token totals, matches, or has the better cost.
func MergeRow(
	existingRow tokenusage.HourlyUsageRow,
	hasExisting bool,
	scannedRow tokenusage.HourlyUsageRow,
) tokenusage.HourlyUsageRow {
	if !hasExisting {
		return scannedRow
	}
	if existingRow.TotalTokens > scannedRow.TotalTokens || RowsMatch(existingRow, scannedRow) {
		return existingRow
	}
	if existingRow.TotalTokens == scannedRow.TotalTokens && shouldPreferExistingCost(existingRow, scannedRow) {
		return existingRow
	}
	return scannedRow
}

// RowsMatch returns true when two rows carry the same observable token state.
func RowsMatch(left, right tokenusage.HourlyUsageRow) bool {
	return left.ProjectID == right.ProjectID &&
		left.WorkspaceID == right.WorkspaceID &&
		left.WorkspacePath == right.WorkspacePath &&
		left.AgentKind == right.AgentKind &&
		left.Model == right.Model &&
		left.ModelNormalized == right.ModelNormalized &&
		left.BucketStartHourUTC == right.BucketStartHourUTC &&
		left.InputTokens == right.InputTokens &&
		left.OutputTokens == right.OutputTokens &&
		left.CachedInputTokens == right.CachedInputTokens &&
		left.CachedWriteTokens == right.CachedWriteTokens &&
		left.ReasoningTokens == right.ReasoningTokens &&
		left.TotalTokens == right.TotalTokens &&
		left.TotalCostMicrosUSD == right.TotalCostMicrosUSD &&
		tokenusage.NormalizedCostSource(left.CostSource) == tokenusage.NormalizedCostSource(right.CostSource) &&
		left.EventCount == right.EventCount &&
		left.SessionCount == right.SessionCount &&
		left.TurnCount == right.TurnCount &&
		left.ToolCallCount == right.ToolCallCount &&
		left.AttributionConfidence == right.AttributionConfidence
}

// CompareRows orders rows by bucket time then composite key.
func CompareRows(left, right tokenusage.HourlyUsageRow) int {
	if left.BucketStartHourUTC != right.BucketStartHourUTC {
		if left.BucketStartHourUTC < right.BucketStartHourUTC {
			return -1
		}
		return 1
	}
	leftKey, rightKey := RowKey(left), RowKey(right)
	if leftKey < rightKey {
		return -1
	}
	if leftKey > rightKey {
		return 1
	}
	return 0
}
