package github

import (
	"errors"
	"strings"
	"time"

	"yishan/apps/cli/internal/apperror"
)

// FailureKind says why a GitHub call through gh failed, so callers can tell
// the user what to do and decide whether to retry.
type FailureKind string

const (
	FailureGHNotInstalled FailureKind = "gh-not-installed"
	FailureNotLoggedIn    FailureKind = "not-logged-in"
	FailureRateLimited    FailureKind = "rate-limited"
	FailureNetwork        FailureKind = "network"
	FailureNotFound       FailureKind = "not-found"
	// FailureForbidden is a refusal (HTTP 403) that is not a rate limit.
	FailureForbidden FailureKind = "forbidden"
	FailureOther     FailureKind = "other"
)

// Failure is a classified GitHub failure. It unwraps to an apperror so RPC
// handlers map it like any other application error.
type Failure struct {
	Kind    FailureKind
	Message string
	// RetryAt is when a rate-limited call may be tried again.
	RetryAt time.Time
}

func (f *Failure) Error() string { return f.Message }

func (f *Failure) Unwrap() error {
	if f.Kind == FailureNotFound {
		return apperror.New(apperror.NotFound, f.Message)
	}
	return apperror.New(apperror.ToolUnavailable, f.Message)
}

var errGHNotInstalled = &Failure{Kind: FailureGHNotInstalled, Message: "GitHub CLI (gh) is not installed"}

// failureOutputs maps fragments of gh error output, lower-cased, to a kind;
// the first match wins.
var failureOutputs = []struct {
	fragment string
	kind     FailureKind
}{
	{"gh) is not installed", FailureGHNotInstalled},
	{"gh auth login", FailureNotLoggedIn},
	{"bad credentials", FailureNotLoggedIn},
	{"http 401", FailureNotLoggedIn},
	{"rate limit", FailureRateLimited},
	{"http 429", FailureRateLimited},
	{"dial tcp", FailureNetwork},
	{"proxyconnect", FailureNetwork},
	{"no such host", FailureNetwork},
	{"i/o timeout", FailureNetwork},
	{"connection refused", FailureNetwork},
	{"connection reset", FailureNetwork},
	{"network is unreachable", FailureNetwork},
	{"tls handshake", FailureNetwork},
	{"error connecting to", FailureNetwork},
	{"http 404", FailureNotFound},
}

// ClassifyFailure turns an error from this package into a Failure: a Failure
// is returned as is, any other error is classified by its message.
func ClassifyFailure(err error) *Failure {
	if err == nil {
		return nil
	}
	var failure *Failure
	if errors.As(err, &failure) {
		return failure
	}
	return classifyOutput(err.Error())
}

func classifyOutput(output string) *Failure {
	message := strings.TrimSpace(output)
	lower := strings.ToLower(message)
	for _, known := range failureOutputs {
		if strings.Contains(lower, known.fragment) {
			return &Failure{Kind: known.kind, Message: message}
		}
	}
	return &Failure{Kind: FailureOther, Message: message}
}
