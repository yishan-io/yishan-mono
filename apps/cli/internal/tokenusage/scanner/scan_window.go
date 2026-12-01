package scanner

import (
	"context"
	"time"

	"yishan/apps/cli/internal/agent/transcript"
)

func scanWindowStart(input ScanInput) (time.Time, bool) {
	if input.ScanSinceUnixMilli <= 0 {
		return time.Time{}, false
	}
	return time.UnixMilli(input.ScanSinceUnixMilli).UTC(), true
}

func isBeforeScanWindow(timestamp time.Time, input ScanInput) bool {
	windowStart, hasWindow := scanWindowStart(input)
	if !hasWindow {
		return false
	}
	return timestamp.UTC().Before(windowStart)
}

// listScanFiles returns the .jsonl files under roots that were modified inside the
// scan window, deduplicated and sorted by path.
func listScanFiles(roots []string, input ScanInput) ([]string, error) {
	opts := transcript.ListOptions{Suffix: ".jsonl"}
	if windowStart, hasWindow := scanWindowStart(input); hasWindow {
		opts.ModifiedSince = windowStart
	}
	files, err := transcript.ListSessionFiles(roots, opts)
	if err != nil {
		return nil, err
	}
	transcript.SortByPath(files)
	return transcript.FilePaths(files), nil
}

// forEachScanLine feeds every line of a session file to fn, stopping early when ctx
// is cancelled or fn fails.
func forEachScanLine(ctx context.Context, path string, fn func(line []byte) error) error {
	return transcript.ForEachLine(path, maxTokenUsageScanLineBytes, func(line []byte) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		return fn(line)
	})
}
