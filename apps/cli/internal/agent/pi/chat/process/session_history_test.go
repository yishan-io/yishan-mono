package process

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

func TestListSessionSummaries_SortsByTimestampAndParsesPreview(t *testing.T) {
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")

	cwd := filepath.Join(homeDir, "worktrees", "pi-project")
	sessionDir := filepath.Join(homeDir, ".yishan", "pi", "agent", "sessions", encodeSessionCWD(cwd))
	if err := os.MkdirAll(sessionDir, 0o755); err != nil {
		t.Fatalf("mkdir session dir: %v", err)
	}

	olderSession := `{"type":"session","version":3,"id":"session-old","timestamp":"2026-07-10T08:00:00.000Z","cwd":"` + cwd + `"}
{"type":"message","id":"user-1","timestamp":"2026-07-10T08:00:02.000Z","message":{"role":"user","content":[{"type":"text","text":"older preview"}]}}
`
	newerSession := `{"type":"session","version":3,"id":"session-new","timestamp":"2026-07-10T10:00:00.000Z","cwd":"` + cwd + `"}
{"type":"model_change","id":"model-1","timestamp":"2026-07-10T10:00:01.000Z","provider":"openai-codex","modelId":"gpt-5.5"}
{"type":"message","id":"user-1","timestamp":"2026-07-10T10:00:02.000Z","message":{"role":"user","content":[{"type":"text","text":"newer preview"}]}}
`

	olderPath := filepath.Join(sessionDir, "2026-07-10T08-00-00-000Z_session-old.jsonl")
	if err := os.WriteFile(olderPath, []byte(olderSession), 0o644); err != nil {
		t.Fatalf("write older session: %v", err)
	}
	newerPath := filepath.Join(sessionDir, "2026-07-10T10-00-00-000Z_session-new.jsonl")
	if err := os.WriteFile(newerPath, []byte(newerSession), 0o644); err != nil {
		t.Fatalf("write newer session: %v", err)
	}

	summaries, err := ListSessionSummaries(context.Background(), cwd)
	if err != nil {
		t.Fatalf("ListSessionSummaries: %v", err)
	}
	if len(summaries) != 2 {
		t.Fatalf("expected 2 summaries, got %d", len(summaries))
	}
	if summaries[0].SessionID != "session-new" {
		t.Fatalf("expected newest session first, got %q", summaries[0].SessionID)
	}
	if summaries[0].Model != "gpt-5.5" {
		t.Fatalf("expected model gpt-5.5, got %q", summaries[0].Model)
	}
	if summaries[0].PreviewText != "newer preview" {
		t.Fatalf("expected preview text from user message, got %q", summaries[0].PreviewText)
	}
	if summaries[0].CWD != cwd {
		t.Fatalf("expected cwd %q, got %q", cwd, summaries[0].CWD)
	}
	if summaries[1].SessionID != "session-old" {
		t.Fatalf("expected older session second, got %q", summaries[1].SessionID)
	}
	if summaries[1].PreviewText != "older preview" {
		t.Fatalf("expected older preview text, got %q", summaries[1].PreviewText)
	}
}

func TestListSessionSummaries_IgnoresLegacyPiRoot(t *testing.T) {
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")

	cwd := filepath.Join(homeDir, "worktrees", "pi-project")
	legacySessionDir := filepath.Join(homeDir, ".pi", "agent", "sessions", encodeSessionCWD(cwd))
	if err := os.MkdirAll(legacySessionDir, 0o755); err != nil {
		t.Fatalf("mkdir legacy session dir: %v", err)
	}
	legacyPath := filepath.Join(legacySessionDir, "2026-07-10T08-00-00-000Z_session-legacy.jsonl")
	legacySession := `{"type":"session","version":3,"id":"session-legacy","timestamp":"2026-07-10T08:00:00.000Z","cwd":"` + cwd + `"}`
	if err := os.WriteFile(legacyPath, []byte(legacySession), 0o644); err != nil {
		t.Fatalf("write legacy session: %v", err)
	}

	summaries, err := ListSessionSummaries(context.Background(), cwd)
	if err != nil {
		t.Fatalf("ListSessionSummaries: %v", err)
	}
	if len(summaries) != 0 {
		t.Fatalf("expected no summaries from legacy root, got %d", len(summaries))
	}
}

func TestListSessionSummaries_IgnoresSubAgentSessions(t *testing.T) {
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")

	cwd := filepath.Join(homeDir, "worktrees", "pi-project")
	sessionDir := filepath.Join(homeDir, ".yishan", "pi", "agent", "sessions", encodeSessionCWD(cwd))
	if err := os.MkdirAll(sessionDir, 0o755); err != nil {
		t.Fatalf("mkdir session dir: %v", err)
	}

	// Main session — no parentSession field.
	mainSession := `{"type":"session","version":3,"id":"session-main","timestamp":"2026-07-10T10:00:00.000Z","cwd":"` + cwd + `"}
{"type":"message","id":"user-1","timestamp":"2026-07-10T10:00:02.000Z","message":{"role":"user","content":[{"type":"text","text":"main session preview"}]}}
`

	// Sub-agent session — has parentSession on the header line.
	subAgentSession := `{"type":"session","version":3,"id":"session-child","timestamp":"2026-07-10T11:00:00.000Z","cwd":"` + cwd + `","parentSession":"/some/parent/session.jsonl"}
{"type":"message","id":"user-1","timestamp":"2026-07-10T11:00:02.000Z","message":{"role":"user","content":[{"type":"text","text":"child session preview"}]}}
`

	mainPath := filepath.Join(sessionDir, "2026-07-10T10-00-00-000Z_session-main.jsonl")
	if err := os.WriteFile(mainPath, []byte(mainSession), 0o644); err != nil {
		t.Fatalf("write main session: %v", err)
	}
	subAgentPath := filepath.Join(sessionDir, "2026-07-10T11-00-00-000Z_session-child.jsonl")
	if err := os.WriteFile(subAgentPath, []byte(subAgentSession), 0o644); err != nil {
		t.Fatalf("write sub-agent session: %v", err)
	}

	summaries, err := ListSessionSummaries(context.Background(), cwd)
	if err != nil {
		t.Fatalf("ListSessionSummaries: %v", err)
	}
	if len(summaries) != 1 {
		t.Fatalf("expected 1 summary (main only), got %d", len(summaries))
	}
	if summaries[0].SessionID != "session-main" {
		t.Fatalf("expected main session, got %q", summaries[0].SessionID)
	}
	if summaries[0].PreviewText != "main session preview" {
		t.Fatalf("expected main session preview, got %q", summaries[0].PreviewText)
	}
}

func TestListSessionSummaries_PrefersHeaderCWDOverDirectoryCWD(t *testing.T) {
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")

	listingCWD := filepath.Join(homeDir, "worktrees", "legacy-project")
	headerCWD := filepath.Join(homeDir, "worktrees", "original-project")
	sessionDir := filepath.Join(homeDir, ".yishan", "pi", "agent", "sessions", encodeSessionCWD(listingCWD))
	if err := os.MkdirAll(sessionDir, 0o755); err != nil {
		t.Fatalf("mkdir session dir: %v", err)
	}

	sessionBody := `{"type":"session","version":3,"id":"session-mismatch","timestamp":"2026-07-10T08:00:00.000Z","cwd":"` + headerCWD + `"}
{"type":"message","id":"user-1","timestamp":"2026-07-10T08:00:02.000Z","message":{"role":"user","content":[{"type":"text","text":"mismatch preview"}]}}
`
	sessionPath := filepath.Join(sessionDir, "2026-07-10T08-00-00-000Z_session-mismatch.jsonl")
	if err := os.WriteFile(sessionPath, []byte(sessionBody), 0o644); err != nil {
		t.Fatalf("write mismatched session: %v", err)
	}

	summaries, err := ListSessionSummaries(context.Background(), listingCWD)
	if err != nil {
		t.Fatalf("ListSessionSummaries: %v", err)
	}
	if len(summaries) != 1 {
		t.Fatalf("expected 1 summary, got %d", len(summaries))
	}
	if summaries[0].CWD != headerCWD {
		t.Fatalf("expected header cwd %q, got %q", headerCWD, summaries[0].CWD)
	}
}

func TestFindSessionFile_ReturnsMatchingTranscriptPath(t *testing.T) {
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")

	cwd := filepath.Join(homeDir, "worktrees", "pi-project")
	sessionDir := filepath.Join(homeDir, ".yishan", "pi", "agent", "sessions", encodeSessionCWD(cwd))
	if err := os.MkdirAll(sessionDir, 0o755); err != nil {
		t.Fatalf("mkdir session dir: %v", err)
	}

	targetPath := filepath.Join(sessionDir, "2026-07-10T10-00-00-000Z_session-target.jsonl")
	if err := os.WriteFile(
		targetPath,
		[]byte(`{"type":"session","version":3,"id":"session-target"}`),
		0o644,
	); err != nil {
		t.Fatalf("write target session: %v", err)
	}
	otherPath := filepath.Join(sessionDir, "2026-07-10T08-00-00-000Z_session-other.jsonl")
	if err := os.WriteFile(
		otherPath,
		[]byte(`{"type":"session","version":3,"id":"session-other"}`),
		0o644,
	); err != nil {
		t.Fatalf("write other session: %v", err)
	}

	filePath, err := FindSessionFile(context.Background(), cwd, "session-target")
	if err != nil {
		t.Fatalf("FindSessionFile: %v", err)
	}
	if filePath != targetPath {
		t.Fatalf("expected %q, got %q", targetPath, filePath)
	}
}

func TestFindSessionFile_NoMatchReturnsEmpty(t *testing.T) {
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")

	cwd := filepath.Join(homeDir, "worktrees", "pi-project")
	sessionDir := filepath.Join(homeDir, ".yishan", "pi", "agent", "sessions", encodeSessionCWD(cwd))
	if err := os.MkdirAll(sessionDir, 0o755); err != nil {
		t.Fatalf("mkdir session dir: %v", err)
	}

	filePath, err := FindSessionFile(context.Background(), cwd, "session-unknown")
	if err != nil {
		t.Fatalf("FindSessionFile: %v", err)
	}
	if filePath != "" {
		t.Fatalf("expected empty path, got %q", filePath)
	}
}

func TestFindSessionFile_MissingDirReturnsEmpty(t *testing.T) {
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")

	cwd := filepath.Join(homeDir, "worktrees", "pi-project")

	filePath, err := FindSessionFile(context.Background(), cwd, "session-unknown")
	if err != nil {
		t.Fatalf("FindSessionFile: %v", err)
	}
	if filePath != "" {
		t.Fatalf("expected empty path, got %q", filePath)
	}
}

func TestEncodeSessionCWD_MatchesPiEncoding(t *testing.T) {
	homeDir := t.TempDir()

	cwd := filepath.Join(homeDir, "worktrees", "pi-project")
	encoded := encodeSessionCWD(cwd)
	if !strings.HasPrefix(encoded, "--") || !strings.HasSuffix(encoded, "--") {
		t.Fatalf("expected -- wrapping, got %q", encoded)
	}
	if strings.Contains(encoded, "/") || strings.Contains(encoded, "\\") {
		t.Fatalf("expected separators encoded to '-', got %q", encoded)
	}

	// Colons (drive letters on Windows) must be encoded too; pi replaces [:/\\] with '-'
	// but on Windows a literal ':' cannot appear in a test path, so exercise it on unix only.
	if runtime.GOOS != "windows" {
		colonCWD := filepath.Join(homeDir, "with:colon", "proj")
		colonEncoded := encodeSessionCWD(colonCWD)
		if strings.Contains(colonEncoded, ":") {
			t.Fatalf("expected colon encoded to '-', got %q", colonEncoded)
		}
		if !strings.Contains(colonEncoded, "with-colon") {
			t.Fatalf("expected colon segment encoded as with-colon, got %q", colonEncoded)
		}
	}
}

func TestParseTimestampValue_ParsesRFC3339AndUnixMillis(t *testing.T) {
	parsed, ok := parseTimestampValue("2026-07-10T10:00:00.000Z")
	if !ok || parsed.UTC().Format(time.RFC3339Nano) != "2026-07-10T10:00:00Z" {
		t.Fatalf("unexpected parsed RFC3339 timestamp: %v %v", parsed, ok)
	}
	parsed, ok = parseTimestampValue(float64(1780007205000))
	if !ok || parsed.UnixMilli() != 1780007205000 {
		t.Fatalf("unexpected parsed unix milli timestamp: %v %v", parsed, ok)
	}
}

func setupSessionLookup(t *testing.T) (string, string) {
	t.Helper()
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("YISHAN_HOME", "")
	cwd := filepath.Join(home, "workspace")
	return cwd, filepath.Join(home, ".yishan", "pi", "agent", "sessions", encodeSessionCWD(cwd))
}

func writeLookupTranscript(t *testing.T, dir, name string) string {
	t.Helper()
	if err := os.MkdirAll(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, name)
	if err := os.WriteFile(path, []byte(`{"type":"session","id":"header-id"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestFindSessionFile_StorageLocations(t *testing.T) {
	cases := []struct {
		name  string
		files []string
		want  string
	}{
		{"legacy", []string{"stamp_target.jsonl"}, "stamp_target.jsonl"},
		{"child", []string{"subagents/stamp_target.jsonl"}, "subagents/stamp_target.jsonl"},
		{"bare child filename", []string{"subagents/target.jsonl"}, "subagents/target.jsonl"},
		{"missing root", nil, ""},
		{"missing child directory", []string{"stamp_other.jsonl"}, ""},
		{"missing id", []string{"subagents/stamp_other.jsonl"}, ""},
		{"duplicate precedence", []string{"z_target.jsonl", "subagents/a_target.jsonl"}, "z_target.jsonl"},
		{"not recursive", []string{"subagents/deeper/stamp_target.jsonl"}, ""},
		{"exact id only", []string{"subagents/stamp_target-extra.jsonl", "subagents/stamp_target.txt"}, ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			cwd, dir := setupSessionLookup(t)
			for _, name := range tc.files {
				writeLookupTranscript(t, filepath.Dir(filepath.Join(dir, name)), filepath.Base(name))
			}
			want := ""
			if tc.want != "" {
				want = filepath.Join(dir, tc.want)
			}
			found, err := FindSessionFile(context.Background(), cwd, "target")
			if err != nil || found != want {
				t.Fatalf("want %q, got %q, err=%v", want, found, err)
			}
		})
	}
}

func TestFindSessionFile_CanceledContext(t *testing.T) {
	for _, location := range []string{"missing", "empty", "child"} {
		t.Run(location, func(t *testing.T) {
			cwd, dir := setupSessionLookup(t)
			if location == "empty" {
				if err := os.MkdirAll(dir, 0o700); err != nil {
					t.Fatal(err)
				}
			}
			if location == "child" {
				writeLookupTranscript(t, filepath.Join(dir, "subagents"), "target.jsonl")
			}
			ctx, cancel := context.WithCancel(context.Background())
			cancel()
			found, err := FindSessionFile(ctx, cwd, "target")
			if found != "" || !errors.Is(err, context.Canceled) {
				t.Fatalf("found=%q err=%v", found, err)
			}
		})
	}
}

func TestFindSessionFile_WrapsDirectoryErrors(t *testing.T) {
	for _, location := range []string{"root", "subagents"} {
		t.Run(location, func(t *testing.T) {
			cwd, dir := setupSessionLookup(t)
			blocked := dir
			if location == "subagents" {
				blocked = filepath.Join(dir, location)
			}
			writeLookupTranscript(t, filepath.Dir(blocked), filepath.Base(blocked))
			found, err := FindSessionFile(context.Background(), cwd, "target")
			var pathErr *os.PathError
			if found != "" || !errors.As(err, &pathErr) || pathErr.Path != blocked || err == pathErr {
				t.Fatalf("want wrapped directory error for %q, found=%q err=%v", blocked, found, err)
			}
		})
	}
}

func TestListSessionSummaries_IgnoresChildDirectory(t *testing.T) {
	cwd, dir := setupSessionLookup(t)
	writeLookupTranscript(t, dir, "main.jsonl")
	// No parentSession header: isolation must come from nonrecursive discovery.
	child := writeLookupTranscript(t, filepath.Join(dir, "subagents"), "child.jsonl")
	newer := time.Now().Add(time.Hour)
	if err := os.Chtimes(child, newer, newer); err != nil {
		t.Fatal(err)
	}
	summaries, err := ListSessionSummaries(context.Background(), cwd)
	if err != nil || len(summaries) != 1 || summaries[0].SessionID != "header-id" {
		t.Fatalf("want only top-level history, summaries=%+v err=%v", summaries, err)
	}
}
