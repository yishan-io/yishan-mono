package entry

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestSummary(t *testing.T) {
	cases := map[string]string{
		"Main takes squash merges. Why: history.": "Main takes squash merges.",
		"# Heading\n\n- 以文件为准。数据库只做索引。":           "以文件为准。",
		"> Quoted line\nsecond":                   "Quoted line",
		"e.g.no-space stays whole":                "e.g.no-space stays whole",
		repeatRune('x', 200):                      repeatRune('x', maxSummaryRunes-1) + "…",
	}
	for body, want := range cases {
		if got := Summary(body); got != want {
			t.Errorf("Summary(%q) = %q, want %q", body, got, want)
		}
	}
}

func TestRenderIndex_OrdersPinnedThenRecentThenSuperseded(t *testing.T) {
	older, newer, pinned := validEntry("older"), validEntry("newer"), validEntry("pinned")
	older.Updated, newer.Updated = "2026-12-02", "2026-12-03"
	pinned.Pinned, pinned.Title = true, "Pin [me]"
	replaced := validEntry("replaced")
	replaced.Status, replaced.SupersededBy = StatusSuperseded, "newer"

	got := string(RenderIndex([]Entry{older, replaced, newer, pinned}))
	want := indexHeader + "\n" +
		"- [Pin \\[me\\]](pinned.md) (pinned, decision, 2026-12-04) — Main takes squash merges only.\n" +
		"- [Squash merge on main](newer.md) (decision, 2026-12-03) — Main takes squash merges only.\n" +
		"- [Squash merge on main](older.md) (decision, 2026-12-02) — Main takes squash merges only.\n" +
		"\n## Superseded\n\n" +
		"- [Squash merge on main](replaced.md) → [newer](newer.md)\n"
	if got != want {
		t.Fatalf("RenderIndex =\n%s\nwant\n%s", got, want)
	}
	if empty := string(RenderIndex(nil)); empty != indexHeader+"\nNo active entries.\n" {
		t.Fatalf("RenderIndex(nil) = %q", empty)
	}
}

func TestWriteIndex_SkipsUnchangedContent(t *testing.T) {
	dir := t.TempDir()
	entries := []Entry{validEntry("rule")}
	if err := WriteIndex(dir, entries); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, IndexFileName)
	past := time.Now().Add(-time.Hour)
	if err := os.Chtimes(path, past, past); err != nil {
		t.Fatal(err)
	}
	if err := WriteIndex(dir, entries); err != nil {
		t.Fatal(err)
	}
	if info, _ := os.Stat(path); !info.ModTime().Equal(past) {
		t.Fatal("WriteIndex rewrote an unchanged index")
	}
	if err := WriteIndex(dir, nil); err != nil {
		t.Fatal(err)
	}
	if data, _ := os.ReadFile(path); string(data) != string(RenderIndex(nil)) {
		t.Fatalf("index after change = %q", data)
	}
}

func repeatRune(r rune, n int) string {
	runes := make([]rune, n)
	for i := range runes {
		runes[i] = r
	}
	return string(runes)
}
