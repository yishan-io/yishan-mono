package mcpservers_test

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/modelcontextprotocol/go-sdk/mcp"

	"yishan/apps/cli/internal/nativeagent"
	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/ext/mcpservers"
	"yishan/apps/cli/internal/nativeagent/session"
)

// serverModeEnv makes the test binary a stdio MCP server, so a session starts
// a real child process for it.
const serverModeEnv = "MCPSERVERS_TEST_SERVER"

// pixel is a 1x1 PNG.
const pixel = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="

func TestMain(m *testing.M) {
	if os.Getenv(serverModeEnv) == "serve" {
		_ = testServer().Run(context.Background(), &mcp.StdioTransport{})
		os.Exit(0)
	}
	os.Exit(m.Run())
}

type echoArgs struct {
	Text string `json:"text"`
}

func testServer() *mcp.Server {
	server := mcp.NewServer(&mcp.Implementation{Name: "test", Version: "1"}, nil)
	mcp.AddTool(server, &mcp.Tool{Name: "echo", Description: "Echo text."},
		func(_ context.Context, _ *mcp.CallToolRequest, args echoArgs) (*mcp.CallToolResult, any, error) {
			return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: "echo: " + args.Text}}}, nil, nil
		})
	mcp.AddTool(server, &mcp.Tool{Name: "snapshot", Description: "Take a picture."},
		func(context.Context, *mcp.CallToolRequest, struct{}) (*mcp.CallToolResult, any, error) {
			data, err := base64.StdEncoding.DecodeString(pixel)
			if err != nil {
				return nil, nil, err
			}
			return &mcp.CallToolResult{
				Content: []mcp.Content{&mcp.ImageContent{Data: data, MIMEType: "image/png"}},
			}, nil, nil
		})
	return server
}

// localServer is the test binary as a stdio server.
func localServer(t *testing.T) map[string]any {
	t.Helper()
	executable, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	return map[string]any{"command": executable, "env": map[string]string{serverModeEnv: "serve"}}
}

// writeProjectServers makes dir a repository with the servers in its
// .mcp.json.
func writeProjectServers(t *testing.T, dir string, servers map[string]any) {
	t.Helper()
	if err := os.MkdirAll(filepath.Join(dir, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}
	data, err := json.Marshal(map[string]any{"mcpServers": servers})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, ".mcp.json"), data, 0o600); err != nil {
		t.Fatal(err)
	}
}

// writeUserServers writes the user's mcp.json.
func writeUserServers(t *testing.T, agentDir string, servers map[string]any) {
	t.Helper()
	data, err := json.Marshal(map[string]any{"mcpServers": servers})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(agentDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(agentDir, "mcp.json"), data, 0o600); err != nil {
		t.Fatal(err)
	}
}

func toolCall(name string, args map[string]any) ai.FauxResponseStep {
	return ai.FauxStaticStep(
		ai.FauxResponse{Content: []ai.FauxContentBlock{ai.FauxToolCall(name, args, nil)}, StopReason: "toolUse"},
	)
}

func reply(text string) ai.FauxResponseStep {
	return ai.FauxStaticStep(ai.FauxResponse{Content: []ai.FauxContentBlock{ai.FauxText(text)}, StopReason: "stop"})
}

// A session gets the tools of the user's MCP servers and the model can call
// them, text and images alike.
func TestSessionCallsUserServerTools(t *testing.T) {
	opened := openSession(t, nil, []ai.FauxResponseStep{
		toolCall("mcp__local__echo", map[string]any{"text": "hi"}),
		toolCall("mcp__local__snapshot", map[string]any{}),
		reply("done"),
	})

	promptAndWait(t, opened, "use the tools")

	results := toolResults(t, opened)
	if len(results) != 2 {
		t.Fatalf("tool results = %+v, want two", results)
	}
	if text := blockText(results[0]); text != "echo: hi" {
		t.Errorf("echo result = %q", text)
	}
	if image := firstImage(results[1]); image == nil || image.MimeType != "image/png" || image.Data != pixel {
		t.Errorf("snapshot result = %+v, want the PNG", results[1].Content)
	}
}

// A tool allowlist that names a server's tools with a pattern holds the tools
// the server registers after the session started.
func TestAllowlistPatternHoldsServerTools(t *testing.T) {
	opened := openSession(t, []string{"read", "mcp__local__*"}, []ai.FauxResponseStep{
		toolCall("mcp__local__echo", map[string]any{"text": "hi"}),
		reply("done"),
	})

	promptAndWait(t, opened, "use the tool")

	results := toolResults(t, opened)
	if len(results) != 1 || blockText(results[0]) != "echo: hi" {
		t.Fatalf("tool results = %+v, want the echo", results)
	}
}

// openSession opens a session with the test binary as the user's server
// "local", the tool allowlist tools and a model that answers with steps.
func openSession(t *testing.T, tools []string, steps []ai.FauxResponseStep) *session.Session {
	t.Helper()
	agent, root := newAgent(t, map[string]any{"local": localServer(t)}, nil)
	return openWith(t, agent, root, tools, steps)
}

// newAgent is an agent in a new root with the user's servers.
func newAgent(t *testing.T, servers map[string]any, sealer mcpservers.Sealer) (*nativeagent.Agent, string) {
	t.Helper()
	root := t.TempDir()
	t.Setenv("PIG_HOME", filepath.Join(root, "pighome"))
	agentDir := filepath.Join(root, "agent")
	writeUserServers(t, agentDir, servers)
	agent, err := nativeagent.New(t.Context(), nativeagent.Options{
		AgentDir: agentDir, SessionsRoot: filepath.Join(root, "sessions"),
		UserHome: filepath.Join(root, "home"), Credentials: ai.NewInMemoryCredentialStore(),
		SecretSealer: sealer,
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(agent.Close)
	return agent, root
}

// openWith opens a session of agent with a model that answers with steps.
func openWith(
	t *testing.T, agent *nativeagent.Agent, root string, tools []string, steps []ai.FauxResponseStep,
) *session.Session {
	t.Helper()
	faux := ai.NewFauxProvider(ai.FauxConfig{ProviderID: "faux", Model: "m"})
	faux.SetResponses(steps)
	if err := agent.Providers().Runtime().RegisterNativeProvider(faux.Provider()); err != nil {
		t.Fatal(err)
	}
	cwd := filepath.Join(root, "ws")
	if err := os.MkdirAll(cwd, 0o755); err != nil {
		t.Fatal(err)
	}
	opened, err := agent.Open(t.Context(), session.OpenOptions{
		SessionID: "s1", CWD: cwd, Model: session.ModelRef{Provider: "faux", ID: "m"}, Tools: tools,
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { opened.Stop() })
	return opened
}

func promptAndWait(t *testing.T, s *session.Session, text string) {
	t.Helper()
	if _, err := s.Prompt(t.Context(), text, session.PromptOptions{}); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 20*time.Second)
	defer cancel()
	if err := s.WaitForIdle(ctx); err != nil {
		t.Fatal(err)
	}
}

func toolResults(t *testing.T, s *session.Session) []conversation.Message {
	t.Helper()
	page, err := s.Messages(t.Context(), "", 0)
	if err != nil {
		t.Fatal(err)
	}
	var out []conversation.Message
	for _, message := range page.Messages {
		if message.Role == conversation.RoleToolResult {
			out = append(out, message)
		}
	}
	return out
}

func blockText(message conversation.Message) string {
	var text string
	for _, block := range message.Content {
		text += block.Text
	}
	return text
}

func firstImage(message conversation.Message) *conversation.Block {
	for i, block := range message.Content {
		if block.Kind == conversation.BlockImage {
			return &message.Content[i]
		}
	}
	return nil
}
