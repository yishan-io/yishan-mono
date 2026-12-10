package cmd

import (
	"context"
	"encoding/json"
	"testing"
	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/internal/daemonclient"

	"github.com/spf13/cobra"
	"github.com/spf13/pflag"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/rpc"
)

func useFakeMemoryDaemon(t *testing.T, client *fakeTaskDaemonClient) {
	t.Helper()
	original := newMemoryDaemonClient
	newMemoryDaemonClient = func(context.Context) (daemonclient.Conn, error) { return client, nil }
	t.Cleanup(func() { newMemoryDaemonClient = original })
}

// runMemoryCommand runs a memory subcommand with args, resetting its flags
// afterwards since the commands are package globals.
func runMemoryCommand(t *testing.T, command *cobra.Command, args ...string) error {
	t.Helper()
	t.Cleanup(func() {
		command.Flags().VisitAll(func(flag *pflag.Flag) {
			_ = flag.Value.Set(flag.DefValue)
			flag.Changed = false
		})
	})
	if err := command.ParseFlags(args); err != nil {
		return err
	}
	return command.RunE(command, command.Flags().Args())
}

func TestMemorySave_SendsTargetOriginAndBody(t *testing.T) {
	t.Setenv(cmdutil.ProjectIDEnvKey, "p1")
	client := &fakeTaskDaemonClient{}
	useFakeMemoryDaemon(t, client)

	err := runMemoryCommand(t, memorySaveCmd, "--type", "decision", "--title", "Squash merge", "--body", "Why.")
	if err != nil {
		t.Fatal(err)
	}
	params, ok := client.calls[0].params.(memory.SaveParams)
	if !ok || client.calls[0].method != rpc.MethodMemorySave {
		t.Fatalf("calls = %+v", client.calls)
	}
	want := memory.SaveParams{
		TargetParams: memory.TargetParams{Scope: memory.ScopeProject, ProjectID: "p1"},
		OriginParams: memory.OriginParams{Actor: memory.ActorAgent}, Type: "decision", Title: "Squash merge",
		Body: "Why.",
	}
	if params != want {
		t.Fatalf("params = %+v\nwant %+v", params, want)
	}
}

func TestMemoryTarget_RequiresWhatEachScopeNeeds(t *testing.T) {
	t.Setenv(cmdutil.ProjectIDEnvKey, "")
	client := &fakeTaskDaemonClient{}
	useFakeMemoryDaemon(t, client)
	for _, args := range [][]string{{"--scope", "project"}, {"--scope", "org"}, {"--scope", "team"}} {
		if err := runMemoryCommand(t, memoryListCmd, args...); err == nil {
			t.Errorf("list %v succeeded, want a usage error", args)
		}
	}
	if err := runMemoryCommand(t, memoryListCmd, "--scope", "user"); err != nil {
		t.Fatal(err)
	}
	if len(client.calls) != 1 || client.calls[0].params.(memory.ListParams).Scope != memory.ScopeUser {
		t.Fatalf("calls = %+v", client.calls)
	}
}

func TestMemoryRender_PrintsTheBlockAsIs(t *testing.T) {
	t.Setenv(cmdutil.ProjectIDEnvKey, "p1")
	client := &fakeTaskDaemonClient{handle: func(_ string, _ any, out any) error {
		raw, _ := json.Marshal(memory.RenderResult{Text: "<memory>\nx\n</memory>\n"})
		return json.Unmarshal(raw, out)
	}}
	useFakeMemoryDaemon(t, client)
	printed := captureStdout(t, func() {
		if err := runMemoryCommand(t, memoryRenderCmd, "--remote-host"); err != nil {
			t.Error(err)
		}
	})
	if printed != "<memory>\nx\n</memory>\n" {
		t.Fatalf("printed %q", printed)
	}
	params := client.calls[0].params.(memory.RenderParams)
	if params.ProjectID != "p1" || !params.RemoteHost {
		t.Fatalf("params = %+v", params)
	}
}
