package scanner

func sumActivityCounts(buckets map[hourlyKey]*hourlyAccumulator) (int64, int64, int64) {
	var turns int64
	var tools int64
	for _, acc := range buckets {
		turns += acc.TurnCount
		tools += acc.ToolCallCount
	}
	return turns, tools, 0
}
