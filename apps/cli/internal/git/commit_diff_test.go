package git

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"yishan/apps/cli/internal/apperror"
)

// commitDiffRepo has a root commit and, on top of it, one commit that edits,
// adds, deletes and renames a file.
func commitDiffRepo(t *testing.T) (root string, first string, second string) {
	t.Helper()
	root = t.TempDir()
	initGitRepo(t, root)
	renamed := strings.Repeat("a line that stays\n", 20)
	writeAndCommit(t, root, "edited.txt", "before\n", "edited")
	writeAndCommit(t, root, "deleted.txt", "gone\n", "deleted")
	writeAndCommit(t, root, "old name.txt", renamed, "renamed")
	first = strings.TrimSpace(runGit(t, root, "rev-list", "--max-parents=0", "HEAD"))

	runGit(t, root, "mv", "old name.txt", "新 name.txt")
	runGit(t, root, "rm", "deleted.txt")
	for name, content := range map[string]string{
		"edited.txt": "after\n", "added.txt": "new\n", "新 name.txt": renamed + "one more\n",
	} {
		if err := os.WriteFile(filepath.Join(root, name), []byte(content), 0o644); err != nil {
			t.Fatalf("write %s: %v", name, err)
		}
	}
	runGit(t, root, "add", "-A")
	runGit(t, root, "commit", "-m", "change everything")
	return root, first, strings.TrimSpace(runGit(t, root, "rev-parse", "HEAD"))
}

func TestClient_ReadCommitDiff_Sides(t *testing.T) {
	root, first, second := commitDiffRepo(t)
	renamed := strings.Repeat("a line that stays\n", 20)
	tests := []struct{ name, hash, path, wantOld, wantNew string }{
		{"edited", second, "edited.txt", "before\n", "after\n"},
		{"abbreviated hash", second[:8], "edited.txt", "before\n", "after\n"},
		{"added", second, "added.txt", "", "new\n"},
		{"deleted", second, "deleted.txt", "gone\n", ""},
		{"renamed and edited", second, "新 name.txt", renamed, renamed + "one more\n"},
		{"root commit", first, "edited.txt", "", "before\n"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			diff, err := NewClient().ReadCommitDiff(context.Background(), root, test.hash, test.path)
			if err != nil {
				t.Fatalf("ReadCommitDiff: %v", err)
			}
			if diff.OldContent != test.wantOld || diff.NewContent != test.wantNew {
				t.Fatalf("got old %q new %q, want old %q new %q",
					diff.OldContent, diff.NewContent, test.wantOld, test.wantNew)
			}
		})
	}
}

func TestClient_ReadCommitDiff_Errors(t *testing.T) {
	root, _, second := commitDiffRepo(t)
	written := filepath.Join(t.TempDir(), "written")
	tests := []struct {
		name, hash, path string
		want             apperror.Code
	}{
		{"option", "--output=" + written, "edited.txt", apperror.InvalidParams},
		{"branch name", "HEAD", "edited.txt", apperror.InvalidParams},
		{"range", second + "..HEAD", "edited.txt", apperror.InvalidParams},
		{"unknown full hash", strings.Repeat("ab", 20), "edited.txt", apperror.NotFound},
		{"unknown short hash", "abcdef12", "edited.txt", apperror.NotFound},
		{"file not in the commit", second, "missing.txt", apperror.NotFound},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			_, err := NewClient().ReadCommitDiff(context.Background(), root, test.hash, test.path)
			assertErrorCode(t, err, test.want)
		})
	}
}

func TestClient_TargetBranchIsNeverReadAsAnOption(t *testing.T) {
	root, _, _ := commitDiffRepo(t)
	client := NewClient()
	target := "--output=written"
	_, diffErr := client.ReadBranchComparisonDiff(context.Background(), root, target, "edited.txt")
	assertErrorCode(t, diffErr, apperror.InvalidParams)
	_, summaryErr := client.BranchDiffSummary(context.Background(), root, target)
	assertErrorCode(t, summaryErr, apperror.InvalidParams)
	_, listErr := client.ListCommitsToTarget(context.Background(), root, target)
	assertErrorCode(t, listErr, apperror.InvalidParams)

	written, err := filepath.Glob(filepath.Join(root, "written*"))
	if err != nil || len(written) != 0 {
		t.Fatalf("git wrote %v (glob error %v)", written, err)
	}
}

func TestClient_ListCommitsToTarget_KeepsNonASCIIPaths(t *testing.T) {
	root, first, second := commitDiffRepo(t)
	runGit(t, root, "branch", "base", first)
	comparison, err := NewClient().ListCommitsToTarget(context.Background(), root, "base")
	if err != nil {
		t.Fatalf("ListCommitsToTarget: %v", err)
	}
	if comparison.Commits[0].Hash != second {
		t.Fatalf("newest commit is %s, want %s", comparison.Commits[0].Hash, second)
	}
	for _, file := range comparison.Commits[0].ChangedFiles {
		if file.Status == "R" && file.Path == "新 name.txt" && file.OldPath == "old name.txt" {
			return
		}
	}
	t.Fatalf("renamed file not listed by its name: %+v", comparison.Commits[0].ChangedFiles)
}

func assertErrorCode(t *testing.T, err error, want apperror.Code) {
	t.Helper()
	var appErr *apperror.Error
	if !errors.As(err, &appErr) || appErr.Code != want {
		t.Fatalf("got error %v, want code %s", err, want)
	}
}
