package git

import (
	"fmt"
	"strings"
)

func parseNumstat(raw string) map[string][2]int {
	out := map[string][2]int{}
	for line := range strings.SplitSeq(raw, "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		parts := strings.Split(line, "\t")
		if len(parts) < 3 {
			continue
		}
		var add, del int
		_, _ = fmt.Sscanf(parts[0], "%d", &add) // "-" (binary) leaves 0
		_, _ = fmt.Sscanf(parts[1], "%d", &del)
		out[parts[2]] = [2]int{add, del}
	}
	return out
}

func normalizeStatusPath(path string) string {
	if arrowIndex := strings.LastIndex(path, " -> "); arrowIndex > 0 {
		path = path[arrowIndex+4:]
	}
	return strings.Trim(path, "\"")
}

func mapStatusToKind(status byte) string {
	switch status {
	case 'A':
		return "added"
	case 'M':
		return "modified"
	case 'D':
		return "deleted"
	case 'R':
		return "renamed"
	case 'C':
		return "copied"
	default:
		return "modified"
	}
}
