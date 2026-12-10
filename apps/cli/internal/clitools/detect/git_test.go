package detect

import (
	"context"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestGitProbeDetect(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name          string
		found         bool
		needsTools    bool
		toolsPresent  bool
		version       string
		want          GitStatus
		wantRunsProbe bool
	}{
		{
			name: "not on PATH",
			want: GitStatus{StatusDetail: "Git is not installed"},
		},
		{
			name: "macOS stub without developer tools", found: true, needsTools: true,
			want: GitStatus{StatusDetail: "Git needs the Xcode Command Line Tools, which are not installed"},
		},
		{
			name: "macOS stub with developer tools", found: true, needsTools: true, toolsPresent: true,
			version: "2.39.5", wantRunsProbe: true,
			want: GitStatus{Installed: true, Version: "2.39.5", StatusDetail: "Detected version 2.39.5"},
		},
		{
			name: "regular git", found: true, version: "2.47.1", wantRunsProbe: true,
			want: GitStatus{Installed: true, Version: "2.47.1", StatusDetail: "Detected version 2.47.1"},
		},
		{
			name: "version unreadable", found: true, wantRunsProbe: true,
			want: GitStatus{Installed: true, StatusDetail: "Detected"},
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			ranGit := false
			probe := gitProbe{
				findGit:               func() (string, bool) { return "/bin/git", tc.found },
				needsDeveloperTools:   func(string) bool { return tc.needsTools },
				developerToolsPresent: func(context.Context) bool { return tc.toolsPresent },
				readVersion: func(context.Context, string) string {
					ranGit = true
					return tc.version
				},
			}
			if got := probe.detect(context.Background()); got != tc.want {
				t.Fatalf("detect() = %#v, want %#v", got, tc.want)
			}
			if ranGit != tc.wantRunsProbe {
				t.Fatalf("ran git = %v, want %v", ranGit, tc.wantRunsProbe)
			}
		})
	}
}

func TestReadGitVersion(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("test targets unix-style executable permissions")
	}
	t.Parallel()

	gitPath := filepath.Join(t.TempDir(), "git")
	script := "#!/bin/sh\necho 'git version 2.39.5 (Apple Git-154)'\n"
	if err := os.WriteFile(gitPath, []byte(script), 0o755); err != nil {
		t.Fatalf("write git script: %v", err)
	}

	if got := readGitVersion(context.Background(), gitPath); got != "2.39.5" {
		t.Fatalf("readGitVersion() = %q, want 2.39.5", got)
	}
}
