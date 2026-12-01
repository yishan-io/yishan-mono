package home

import (
	"testing"
)

func TestExtensionNameFromSource_HandlesAllSpecForms(t *testing.T) {
	cases := []struct {
		source string
		want   string
	}{
		{"npm:pi-web-fetch", "pi-web-fetch"},
		{"npm:@yishan-io/pi-notify@1.2.3", "@yishan-io/pi-notify"},
		{"git:owner/repo@main", "repo"},
		{"git:git@github.com:user/repo", "repo"},
		{"git:https://github.com/org/ext", "ext"},
		{"git:gitlab.com/group/project", "project"},
		{"/tmp/local-ext.ts", "local-ext.ts"},
	}
	for _, tc := range cases {
		if got := extensionNameFromSource(tc.source); got != tc.want {
			t.Fatalf("extensionNameFromSource(%q) = %q, want %q", tc.source, got, tc.want)
		}
	}
}

func TestParseGitSourceParts_AllSpecForms(t *testing.T) {
	cases := []struct {
		spec string
		host string
		path string
	}{
		{"owner/repo@main", "github.com", "owner/repo"},
		{"git@github.com:user/repo", "github.com", "user/repo"},
		{"git@github.com:user/repo@main", "github.com", "user/repo"},
		{"https://github.com/org/ext", "github.com", "org/ext"},
		{"ssh://git@gitlab.com/group/project", "gitlab.com", "group/project"},
		{"gitlab.com/group/project", "gitlab.com", "group/project"},
		{"local-path", "", ""},
	}
	for _, tc := range cases {
		host, path := parseGitSourceParts(tc.spec)
		if host != tc.host || path != tc.path {
			t.Fatalf("parseGitSourceParts(%q) = (%q, %q), want (%q, %q)", tc.spec, host, path, tc.host, tc.path)
		}
	}
}
