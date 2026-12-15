package points

import (
	"regexp"
	"strconv"
	"strings"
)

var (
	pullRequestRef = regexp.MustCompile(`(?i)^(?:pr\s*)?#?\s*(\d{1,7})$`)
	taskKeyRef     = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9]*-\d+$`)
	taskIDRef      = regexp.MustCompile(`^[0-9a-fA-F][0-9a-fA-F-]{7,35}$`)
)

// Ref is what a point's ref names.
type Ref struct {
	Kind FactKind
	// Task is a task key or id (prefix) for FactTask.
	Task string
	// Number is the pull request number for FactPullRequest.
	Number int
}

// ParseRef reads a ref the model wrote: a task key ("YISHA-574"), a task id
// or a prefix of one, or a pull request number ("#714", "PR 714"). False for
// anything else.
func ParseRef(ref string) (Ref, bool) {
	ref = strings.TrimSpace(ref)
	if match := pullRequestRef.FindStringSubmatch(ref); match != nil {
		number, err := strconv.Atoi(match[1])
		return Ref{Kind: FactPullRequest, Number: number}, err == nil && number > 0
	}
	if taskKeyRef.MatchString(ref) && !taskIDRef.MatchString(ref) {
		return Ref{Kind: FactTask, Task: strings.ToUpper(ref)}, true
	}
	if taskIDRef.MatchString(ref) && strings.ContainsAny(ref, "0123456789") {
		return Ref{Kind: FactTask, Task: strings.ToLower(ref)}, true
	}
	return Ref{}, false
}
