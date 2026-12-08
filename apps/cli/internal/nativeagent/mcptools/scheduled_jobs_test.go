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
	"yishan/apps/cli/internal/nativeagent/ext/schedulejob"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/scheduledjob"
)

// fakeJobDaemon answers the scheduled job methods with job j1 and records
// each call's method and params.
type fakeJobDaemon struct {
	methods []string
	params  map[string]any
}

func (f *fakeJobDaemon) CallContext(_ context.Context, method string, params any, out any) error {
	f.methods = append(f.methods, method)
	f.params[method] = params
	var result any = scheduledjob.Job{ID: "j1", Name: "Deps", Status: scheduledjob.StatusPaused}
	switch method {
	case rpc.MethodScheduledJobList:
		result = []scheduledjob.Job{{ID: "j1", Name: "Deps"}}
	case rpc.MethodScheduledJobRunNow:
		result = scheduledjob.RunNowResult{OK: true, Run: scheduledjob.Run{ID: "r1", JobID: "j1"}}
	}
	raw, _ := json.Marshal(result)
	return json.Unmarshal(raw, out)
}

func connectJobServer(t *testing.T, daemon *fakeJobDaemon) *mcp.ClientSession {
	t.Helper()
	server := mcp.NewServer(&mcp.Implementation{Name: "yishan", Version: "test"}, nil)
	RegisterScheduledJobs(server, daemon, "p1")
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

func TestMCPServesTheYishanAgentsScheduledJobTools(t *testing.T) {
	session := connectJobServer(t, &fakeJobDaemon{params: map[string]any{}})
	listed, err := session.ListTools(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	definitions := schedulejob.Definitions()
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

func TestMCPScheduledJobToolsCallTheDaemon(t *testing.T) {
	daemon := &fakeJobDaemon{params: map[string]any{}}
	session := connectJobServer(t, daemon)

	if text := callJobTool(t, session, "scheduled_job_list", nil); !strings.Contains(text, "Deps") {
		t.Fatalf("scheduled_job_list text = %q", text)
	}
	if got := daemon.params[rpc.MethodScheduledJobList]; got != (rpc.ScheduledJobListParams{ProjectID: "p1"}) {
		t.Fatalf("listed %+v, want the session's project", got)
	}

	callJobTool(t, session, "scheduled_job_create", map[string]any{
		"name": "Deps", "prompt": "Check the dependencies.", "cronExpression": "0 9 * * 1",
	})
	created := daemon.params[rpc.MethodScheduledJobCreate].(rpc.ScheduledJobCreateParams)
	if created.ProjectID != "p1" || created.Timezone != schedulejob.LocalTimezone() {
		t.Fatalf("created %+v, want the session's project and this machine's zone", created)
	}

	callJobTool(t, session, "scheduled_job_update", map[string]any{"jobId": "j1", "status": "paused"})
	text := callJobTool(t, session, "scheduled_job_run", map[string]any{"jobId": "j1"})
	if !strings.Contains(text, "r1") {
		t.Fatalf("scheduled_job_run text = %q", text)
	}
	if !slices.Contains(daemon.methods, rpc.MethodScheduledJobPause) {
		t.Fatalf("methods = %v, want a pause", daemon.methods)
	}

	invalid, err := session.CallTool(t.Context(), &mcp.CallToolParams{Name: "scheduled_job_runs"})
	if err == nil && !invalid.IsError {
		t.Fatal("scheduled_job_runs without a jobId succeeded")
	}
}

func TestInstructionsDescribeTheScheduledJobToolsOnlyWhenOffered(t *testing.T) {
	if !strings.Contains(Instructions(true), "scheduled_job_create") {
		t.Error("instructions miss the scheduled job tools")
	}
	if strings.Contains(Instructions(false), "scheduled_job_") {
		t.Error("instructions describe scheduled job tools that are not offered")
	}
}

func TestAScheduledRunDoesNotGetTheScheduledJobTools(t *testing.T) {
	t.Setenv(agentenv.ScheduledJobEnvKey, "")
	if !OffersScheduledJobs() {
		t.Error("an interactive session misses the scheduled job tools")
	}
	t.Setenv(agentenv.ScheduledJobEnvKey, "1")
	if OffersScheduledJobs() {
		t.Error("a scheduled run gets the scheduled job tools")
	}
}
