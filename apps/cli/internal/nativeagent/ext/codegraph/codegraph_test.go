package codegraph

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// TestMain lets the test binary act as `codegraph serve --mcp`: a fake server
// whose tool answers with the project path and the arguments it received.
func TestMain(m *testing.M) {
	if os.Getenv("FAKE_CODEGRAPH") == "1" {
		serveFakeCodeGraph()
		return
	}
	os.Exit(m.Run())
}

func serveFakeCodeGraph() {
	server := mcp.NewServer(&mcp.Implementation{Name: "codegraph", Version: "test"}, nil)
	project := os.Args[len(os.Args)-1]
	mcp.AddTool(server, &mcp.Tool{Name: "codegraph_search"},
		func(_ context.Context, _ *mcp.CallToolRequest, args map[string]any) (*mcp.CallToolResult, any, error) {
			encoded, _ := json.Marshal(args)
			return &mcp.CallToolResult{
				Content: []mcp.Content{&mcp.TextContent{Text: project + " " + string(encoded)}},
			}, nil, nil
		})
	_ = server.Run(context.Background(), &mcp.StdioTransport{})
}

// installFakeCodeGraph puts a `codegraph` on PATH that runs this test binary as the fake server.
func installFakeCodeGraph(t *testing.T) {
	t.Helper()
	dir := t.TempDir()
	script := "#!/bin/sh\nFAKE_CODEGRAPH=1 exec " + os.Args[0] + " \"$@\"\n"
	if err := os.WriteFile(filepath.Join(dir, "codegraph"), []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", dir+string(os.PathListSeparator)+os.Getenv("PATH"))
}

func definition(t *testing.T, caller Caller, cwd, name string) extension.ToolDefinition {
	t.Helper()
	for _, tl := range tools {
		if tl.name == name {
			return tl.definition(caller, cwd)
		}
	}
	t.Fatalf("no tool %s", name)
	return extension.ToolDefinition{}
}

func text(result extension.AgentToolResult) string { return result.Content[0].(ai.TextContent).Text }

func TestToolsAreThoseOfPiCodeGraphWithValidSchemas(t *testing.T) {
	var names []string
	for _, tl := range tools {
		names = append(names, tl.name)
		var schema map[string]any
		if err := json.Unmarshal([]byte(tl.schema()), &schema); err != nil {
			t.Fatalf("%s schema: %v", tl.name, err)
		}
	}
	want := "codegraph_search codegraph_callers codegraph_callees codegraph_impact codegraph_explore " +
		"codegraph_node codegraph_status codegraph_files"
	if got := strings.Join(names, " "); got != want {
		t.Fatalf("tools = %s", got)
	}
}

func TestSearchRunsAShortLivedCodeGraphForTheSessionsProject(t *testing.T) {
	if os.PathSeparator != '/' {
		t.Skip("the fake codegraph is a shell script")
	}
	installFakeCodeGraph(t)
	caller := MCPCaller{}
	if !caller.Available() {
		t.Fatal("the fake codegraph is not found")
	}
	project := t.TempDir()
	search := definition(t, caller, project, "codegraph_search")
	result, err := search.Execute(t.Context(), "call-1", json.RawMessage(`{"query": "Render"}`), nil)
	if err != nil {
		t.Fatal(err)
	}
	if got := text(result); got != project+` {"limit":10,"query":"Render"}` {
		t.Fatalf("result = %q", got)
	}
	if _, err := search.Execute(
		t.Context(),
		"call-2",
		json.RawMessage(`{"query": "x", "projectPath": "rel"}`),
		nil,
	); err == nil {
		t.Fatal("a relative project path was accepted")
	}
}

type fixedCaller string

func (fixedCaller) Available() bool { return true }

func (f fixedCaller) Call(context.Context, string, string, map[string]any) (string, error) {
	return string(f), nil
}

func TestFilesAreListedRelativeToTheProject(t *testing.T) {
	project := t.TempDir()
	files := definition(
		t,
		fixedCaller(filepath.Join(project, "a/b.go")+"\n/elsewhere/c.go"),
		project,
		"codegraph_files",
	)
	result, err := files.Execute(t.Context(), "call-1", json.RawMessage(`{}`), nil)
	if err != nil || text(result) != "a/b.go\n/elsewhere/c.go" {
		t.Fatalf("files = %q, %v", text(result), err)
	}
}

func TestALongResultKeepsItsHeadAndSavesTheWhole(t *testing.T) {
	long := strings.Repeat("line\n", maxResultLines+10)
	status := definition(t, fixedCaller(long), t.TempDir(), "codegraph_status")
	result, err := status.Execute(t.Context(), "call-1", json.RawMessage(`{}`), nil)
	if err != nil {
		t.Fatal(err)
	}
	details, _ := result.Details.(map[string]any)
	saved, err := os.ReadFile(details["fullOutputPath"].(string))
	if err != nil || string(saved) != long || !strings.Contains(text(result), "[Output truncated. Full output: ") {
		t.Fatalf("saved %d bytes, %v; text tail %q", len(saved), err, text(result)[len(text(result))-80:])
	}
}
