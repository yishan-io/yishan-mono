package mcptools

import (
	"context"
	"encoding/json"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/MichaelKinsy/PiG/coding/extension"
	"github.com/modelcontextprotocol/go-sdk/mcp"

	agentenv "yishan/apps/cli/internal/agent/env"
	"yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/nativeagent/ext/automationtool"
	"yishan/apps/cli/internal/rpc"
)

// fakeJobDaemon answers the automation methods with automation a1 and records
// each call's method and params.
type fakeJobDaemon struct {
	methods []string
	params  map[string]any
}

func (f *fakeJobDaemon) CallContext(_ context.Context, method string, params any, out any) error {
	f.methods = append(f.methods, method)
	f.params[method] = params
	var result any = automation.Automation{ID: "a1", Name: "Deps", Status: automation.StatusPaused}
	switch method {
	case rpc.MethodAutomationList:
		result = []automation.Automation{{ID: "a1", Name: "Deps"}}
	case rpc.MethodAutomationRunNow:
		result = automation.RunNowResult{OK: true, Run: automation.Run{ID: "r1", AutomationID: "a1"}}
	}
	raw, _ := json.Marshal(result)
	return json.Unmarshal(raw, out)
}

func connectJobServer(t *testing.T, daemon *fakeJobDaemon) *mcp.ClientSession {
	t.Helper()
	server := mcp.NewServer(&mcp.Implementation{Name: "yishan", Version: "test"}, nil)
	RegisterAutomations(server, daemon, "p1")
	serverTransport, clientTransport := mcp.NewInMemoryTransports()
	if _, err := server.Connect(t.Context(), serverTransport, nil); err != nil {
		t.Fatal(err)
	}
	client := mcp.NewClient(&mcp.Implementation{Name: "client", Version: "test"}, nil)
	session, err := client.Connect(t.Context(), clientTransport, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = session.Close() })
	return session
}

func callJobTool(t *testing.T, session *mcp.ClientSession, name string, args map[string]any) string {
	t.Helper()
	result, err := session.CallTool(t.Context(), &mcp.CallToolParams{Name: name, Arguments: args})
	if err != nil || result.IsError {
		t.Fatalf("%s = %+v, %v", name, result, err)
	}
	return result.Content[0].(*mcp.TextContent).Text
}

func TestMCPServesTheYishanAgentsAutomationTools(t *testing.T) {
	session := connectJobServer(t, &fakeJobDaemon{params: map[string]any{}})
	listed, err := session.ListTools(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	definitions := automationtool.Definitions()
	if len(listed.Tools) != len(definitions) {
		t.Fatalf("tools = %d, want %d", len(listed.Tools), len(definitions))
	}
	for i, tool := range listed.Tools {
		index := slices.IndexFunc(definitions, func(d extension.ToolDefinition) bool { return d.Name == tool.Name })
		if index < 0 {
			t.Fatalf("tool %d %q is not a Yishan agent tool", i, tool.Name)
		}
		definition := definitions[index]
		var schema, want any
		raw, _ := json.Marshal(tool.InputSchema)
		wantRaw, _ := json.Marshal(definition.Parameters)
		_, _ = json.Unmarshal(raw, &schema), json.Unmarshal(wantRaw, &want)
		if tool.Description != definition.Description || !reflect.DeepEqual(schema, want) {
			t.Errorf("%s differs from the Yishan agent's tool", tool.Name)
		}
	}
}

func TestMCPAutomationToolsCallTheDaemon(t *testing.T) {
	daemon := &fakeJobDaemon{params: map[string]any{}}
	session := connectJobServer(t, daemon)

	if text := callJobTool(t, session, "automation_list", nil); !strings.Contains(text, "Deps") {
		t.Fatalf("automation_list text = %q", text)
	}
	if got := daemon.params[rpc.MethodAutomationList]; got != (rpc.AutomationListParams{ProjectID: "p1"}) {
		t.Fatalf("listed %+v, want the session's project", got)
	}

	callJobTool(t, session, "automation_create", map[string]any{
		"name":    "Deps",
		"trigger": map[string]any{"schedule": map[string]any{"cronExpression": "0 9 * * 1"}},
		"action":  map[string]any{"agentRun": map[string]any{"prompt": "Check the dependencies."}},
	})
	created := daemon.params[rpc.MethodAutomationCreate].(rpc.AutomationCreateParams)
	if created.ProjectID != "p1" || created.Trigger.Schedule.Timezone != automation.LocalTimezone() {
		t.Fatalf("created %+v, want the session's project and this machine's zone", created)
	}

	callJobTool(t, session, "automation_update", map[string]any{"automationId": "a1", "status": "paused"})
	text := callJobTool(t, session, "automation_run", map[string]any{"automationId": "a1"})
	if !strings.Contains(text, "r1") {
		t.Fatalf("automation_run text = %q", text)
	}
	if !slices.Contains(daemon.methods, rpc.MethodAutomationSetStatus) {
		t.Fatalf("methods = %v, want a pause", daemon.methods)
	}

	invalid, err := session.CallTool(t.Context(), &mcp.CallToolParams{Name: "automation_runs"})
	if err == nil && !invalid.IsError {
		t.Fatal("automation_runs without an automationId succeeded")
	}
}

func TestInstructionsDescribeTheAutomationToolsOnlyWhenOffered(t *testing.T) {
	if !strings.Contains(Instructions(true), "automation_create") {
		t.Error("instructions miss the automation tools")
	}
	if strings.Contains(Instructions(false), "automation_") {
		t.Error("instructions describe automation tools that are not offered")
	}
}

func TestAnAutomationRunDoesNotGetTheAutomationTools(t *testing.T) {
	t.Setenv(agentenv.AutomationRunEnvKey, "")
	if !OffersAutomations() {
		t.Error("an interactive session misses the automation tools")
	}
	t.Setenv(agentenv.AutomationRunEnvKey, "1")
	if OffersAutomations() {
		t.Error("an automation's run gets the automation tools")
	}
}
