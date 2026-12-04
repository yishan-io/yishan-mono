package entry

import (
	"errors"
	"strings"
	"testing"
)

func TestMarshal_WritesPlainFrontmatter(t *testing.T) {
	e := validEntry("squash-merge")
	e.Title = "Squash: always"
	data, err := e.Marshal()
	if err != nil {
		t.Fatal(err)
	}
	want := "---\ntype: decision\ntitle: 'Squash: always'\ncreated: 2026-12-01\nupdated: 2026-12-04\n" +
		"source: session 019e\nstatus: active\npinned: false\n---\n\n" +
		"Main takes squash merges only. Why: one commit per change.\n"
	if string(data) != want {
		t.Fatalf("Marshal =\n%s\nwant\n%s", data, want)
	}
}

func TestParse_RoundTripsMarshal(t *testing.T) {
	e := validEntry("old-rule")
	e.Status, e.SupersededBy, e.Pinned = StatusSuperseded, "new-rule", true
	e.Title = `He said "ship it" — 现在`
	e.Body = "Line one.\n\n- detail"
	data, err := e.Marshal()
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := Parse(e.Slug, data)
	if err != nil {
		t.Fatal(err)
	}
	if parsed != e {
		t.Fatalf("Parse = %+v, want %+v", parsed, e)
	}
}

func TestParse_AcceptsHandWrittenFile(t *testing.T) {
	text := "\uFEFF---\r\ntype: convention\r\ntitle:  Tabs count as 4  \r\ncreated: 2026-12-01\r\n" +
		"updated: 2026-12-02\r\nowner: me\r\n---\r\n\r\nGo lines stay within 120 columns.\r\n"
	parsed, err := Parse("tabs", []byte(text))
	if err != nil {
		t.Fatal(err)
	}
	if parsed.Status != StatusActive || parsed.Title != "Tabs count as 4" ||
		parsed.Body != "Go lines stay within 120 columns." || parsed.Pinned {
		t.Fatalf("Parse = %+v", parsed)
	}
}

func TestParse_RejectsBrokenFiles(t *testing.T) {
	cases := map[string]string{
		"no frontmatter": "type: decision\n",
		"unclosed":       "---\ntype: decision\n",
		"bad yaml":       "---\ntitle: a: b\n---\nbody\n",
		"invalid entry":  "---\ntype: decision\ntitle: t\ncreated: 2026-12-01\nupdated: 2026-12-01\n---\n\n",
	}
	for name, text := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := Parse("slug", []byte(text))
			if !errors.Is(err, ErrInvalid) || !strings.Contains(err.Error(), "slug") {
				t.Fatalf("Parse = %v, want ErrInvalid naming the slug", err)
			}
		})
	}
}
