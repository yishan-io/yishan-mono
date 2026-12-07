package pr

import (
	"testing"

	"yishan/apps/cli/internal/workspace"
)

func TestFindTracked(t *testing.T) {
	tracked := []workspace.TrackedPullRequest{
		{PullRequest: workspace.PullRequest{NameWithOwner: "acme/app", Number: 7}},
		{PullRequest: workspace.PullRequest{NameWithOwner: "acme/lib", Number: 7}},
		{PullRequest: workspace.PullRequest{NameWithOwner: "acme/lib", Number: 9}},
	}
	for reference, want := range map[string]string{
		"https://github.com/acme/app/pull/7": "acme/app",
		"ACME/lib#7":                         "acme/lib",
		"9":                                  "acme/lib",
		"#9":                                 "acme/lib",
	} {
		pr, err := findTracked(tracked, reference)
		if err != nil || pr.NameWithOwner != want {
			t.Errorf("findTracked(%q) = %+v, %v; want %s", reference, pr, err, want)
		}
	}
	for _, reference := range []string{"7", "8", "feature"} {
		if _, err := findTracked(tracked, reference); err == nil {
			t.Errorf("findTracked(%q) must fail (ambiguous or unknown)", reference)
		}
	}
}
