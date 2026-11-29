package workspace

import (
	gitexec "yishan/apps/cli/internal/git/exec"
)

func splitLines(s string) []string {
	var lines []string
	lines = append(lines, gitexec.SplitNonEmptyLines(s)...)
	return lines
}
