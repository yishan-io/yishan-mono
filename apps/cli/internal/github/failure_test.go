package github

import (
	"errors"
	"testing"

	"yishan/apps/cli/internal/apperror"
)

func TestClassifyFailure_ReadsGHMessages(t *testing.T) {
	for _, test := range []struct {
		message string
		want    FailureKind
	}{
		{"GitHub CLI (gh) is not installed", FailureGHNotInstalled},
		{"To get started with GitHub CLI, please run:  gh auth login", FailureNotLoggedIn},
		{"gh: Bad credentials (HTTP 401)", FailureNotLoggedIn},
		{"GraphQL: API rate limit exceeded for user ID 1.", FailureRateLimited},
		{"You have exceeded a secondary rate limit", FailureRateLimited},
		{`Get "https://api.github.com/x": proxyconnect tcp: dial tcp 127.0.0.1:9: connection refused`, FailureNetwork},
		{"gh: Not Found (HTTP 404)", FailureNotFound},
		{"something unexpected", FailureOther},
	} {
		failure := ClassifyFailure(apperror.New(apperror.ToolUnavailable, test.message))
		if failure.Kind != test.want {
			t.Errorf("ClassifyFailure(%q) = %s, want %s", test.message, failure.Kind, test.want)
		}
	}
	if ClassifyFailure(nil) != nil {
		t.Error("ClassifyFailure(nil) must be nil")
	}
}

func TestFailure_KeepsKindAndUnwrapsToAppError(t *testing.T) {
	original := &Failure{Kind: FailureRateLimited, Message: "slow down"}
	wrapped := errors.Join(errors.New("context"), original)
	if got := ClassifyFailure(wrapped); got != original {
		t.Fatalf("a wrapped Failure must be returned as is, got %+v", got)
	}

	var appError *apperror.Error
	if !errors.As(original, &appError) || appError.Code != apperror.ToolUnavailable {
		t.Fatalf("expected a tool_unavailable apperror, got %v", appError)
	}
	notFound := &Failure{Kind: FailureNotFound, Message: "gone"}
	if !errors.As(notFound, &appError) || appError.Code != apperror.NotFound {
		t.Fatalf("expected a not_found apperror, got %v", appError)
	}
}
