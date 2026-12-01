package home

import (
	"testing"
)

func TestParseAgentFrontMatter_ToolsBlockAndInline(t *testing.T) {
	block := []byte(
		"---\nname: block-helper\ndescription: Helper\ntools:\n  - read\n  - grep\nread_only: true\n---\n# body\n",
	)
	meta := parseAgentFrontMatter(block)
	if len(meta.Tools) != 2 || meta.Tools[0] != "read" || meta.Tools[1] != "grep" {
		t.Fatalf("expected block tools [read grep], got %#v", meta.Tools)
	}

	inline := []byte("---\nname: inline-helper\ntools: [read, \"glob\", 'bash']\n---\n# body\n")
	meta = parseAgentFrontMatter(inline)
	if len(meta.Tools) != 3 || meta.Tools[0] != "read" || meta.Tools[1] != "glob" || meta.Tools[2] != "bash" {
		t.Fatalf("expected inline tools [read glob bash], got %#v", meta.Tools)
	}

	none := []byte("---\nname: no-tools\n---\n# body\n")
	if meta := parseAgentFrontMatter(none); len(meta.Tools) != 0 {
		t.Fatalf("expected no tools, got %#v", meta.Tools)
	}
}
