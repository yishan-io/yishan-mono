package claudestream

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestListModels_readsTheModelsWithoutASession(t *testing.T) {
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	fixture, err := filepath.Abs(filepath.Join("testdata", "set_model.jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	argsFile := filepath.Join(t.TempDir(), "args")
	env := append(os.Environ(), fakeFixtureEnv+"="+fixture, fakeArgsEnv+"="+argsFile)

	models, err := ListModels(context.Background(), ListModelsOptions{Binary: exe, Env: env, CWD: t.TempDir()})
	if err != nil {
		t.Fatalf("list models: %v", err)
	}
	if len(models) != 2 || models[0].Value != "opus" || models[0].Name != "Opus 5.5" || models[1].Value != "fable" {
		t.Fatalf("models = %+v", models)
	}
	args, err := os.ReadFile(argsFile)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"--no-session-persistence", `{"disableAllHooks":true}`} {
		if !strings.Contains(string(args), want) {
			t.Fatalf("args %q lack %s", args, want)
		}
	}
}

func TestListModels_reportsACLIThatCannotStart(t *testing.T) {
	_, err := ListModels(context.Background(), ListModelsOptions{Binary: filepath.Join(t.TempDir(), "claude")})
	if err == nil {
		t.Fatal("want an error")
	}
}
