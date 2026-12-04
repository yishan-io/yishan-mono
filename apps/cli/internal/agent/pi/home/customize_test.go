package home

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"yishan/apps/cli/internal/rpc"
)

func TestAgentWire_EmptyCollectionsKeepTheirJSONShapes(t *testing.T) {
	for _, test := range []struct {
		result any
		want   string
	}{
		{SkillListResult{}, `"skills":[]`},
		{PiExtensionsListResult{}, `"extensions":[]`},
		{PiToolsListResult{}, `"tools":[]`},
		{PiAgentsListResult{Agents: []PiAgentInfo{{Name: "helper"}}}, `"tools":[]`},
		{SkillDetail{}, `"files":{}`},
	} {
		encoded, err := rpc.EncodeResult(test.result)
		if err != nil {
			t.Fatal(err)
		}
		wire, err := json.Marshal(encoded)
		if err != nil || !strings.Contains(string(wire), test.want) {
			t.Fatalf("wire = %s, %v; want %s", wire, err, test.want)
		}
	}
}

func TestCustomizeExtensionsList_OnCleanHome(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("YISHAN_HOME", "")
	result, err := extensionsList(context.Background())
	if err != nil {
		t.Fatalf("CustomizeExtensionsList: %v", err)
	}
	extensions := result.Extensions
	if len(extensions) == 0 {
		t.Fatal("expected default extensions listed on clean home")
	}
	for _, ext := range extensions {
		if !ext.Official {
			t.Fatalf("expected only official extensions on clean home, got %#v", ext)
		}
	}
}

func TestCustomize_UnknownNamespace(t *testing.T) {
	router := customizeTestRouter()
	_, err := router.Call(context.Background(), nil, "customize.themes.list", nil)
	assertRPCErrorCode(t, err, rpc.CodeMethodNotFound)
}

func TestCustomizeExtensions_UnknownMethod(t *testing.T) {
	router := customizeTestRouter()
	_, err := router.Call(context.Background(), nil, "customize.extensions.frobnicate", nil)
	assertRPCErrorCode(t, err, rpc.CodeMethodNotFound)
}

func TestCustomizeExtensionsInstall_MissingSource(t *testing.T) {
	_, err := extensionsInstall(context.Background(), rpc.CustomizeExtensionSourceParams{})
	assertRPCErrorCode(t, err, rpc.CodeInvalidParams)
}

func TestCustomizeExtensionsRemove_MissingSource(t *testing.T) {
	_, err := extensionsRemove(context.Background(), rpc.CustomizeExtensionSourceParams{})
	assertRPCErrorCode(t, err, rpc.CodeInvalidParams)
}

func TestCustomizeExtensionsRemove_OfficialRejected(t *testing.T) {
	// Official extensions are rejected even on a clean home (they are listed
	// as managed defaults by ListPiExtensions).
	t.Setenv("HOME", t.TempDir())
	t.Setenv("YISHAN_HOME", "")
	_, err := extensionsRemove(
		context.Background(),
		rpc.CustomizeExtensionSourceParams{Source: "npm:@yishan-io/pi-notify"},
	)
	assertRPCErrorCode(t, err, rpc.CodeInvalidParams)
}

func TestCustomizeToolsList_ReturnsToolsResponse(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("shell collector fixture is unix-only")
	}
	resetPiToolCatalogCache(t)
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")
	agentDir := filepath.Join(homeDir, ".yishan", "pi", "agent")
	if err := os.MkdirAll(agentDir, 0o755); err != nil {
		t.Fatalf("create managed agent directory: %v", err)
	}
	binDir := t.TempDir()
	piPath := filepath.Join(binDir, "pi")
	catalogOutput := "__YISHAN_TOOL_CATALOG__:[\"read\",\"grep\"]\\n"
	if err := os.WriteFile(piPath, []byte("#!/bin/sh\nprintf '"+catalogOutput+"'\n"), 0o755); err != nil {
		t.Fatalf("write fake pi: %v", err)
	}
	t.Setenv("PATH", binDir+string(os.PathListSeparator)+os.Getenv("PATH"))

	router := customizeTestRouter()
	result, err := router.Call(context.Background(), nil, rpc.MethodCustomizeToolsList, nil)
	if err != nil {
		t.Fatalf("CustomizeToolsList: %v", err)
	}
	payload, ok := result.(PiToolsListResult)
	if !ok {
		t.Fatalf("response = %#v, want exactly {tools: []string}", result)
	}
	tools := payload.Tools
	if len(tools) != 2 || tools[0] != "read" || tools[1] != "grep" {
		t.Fatalf("response = %#v, want exactly {tools: []string{read, grep}}", result)
	}
}

func TestCustomize_RoutesExtensionsMethods(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("YISHAN_HOME", "")
	router := customizeTestRouter()

	for _, method := range []string{
		rpc.MethodCustomizeExtensionsList,
		rpc.MethodCustomizeExtensionsInstall,
		rpc.MethodCustomizeExtensionsRemove,
		rpc.MethodCustomizeExtensionsUpdate,
	} {
		_, err := router.Call(context.Background(), nil, method, json.RawMessage(`{}`))
		if err == nil {
			continue // list succeeds on clean home; mutations fail on missing params
		}
		assertNotRPCErrorCode(t, err, rpc.CodeMethodNotFound, method)
	}
}

func customizeTestRouter() *rpc.Router {
	router := rpc.NewRouter()
	registerCustomizeRPC(router)
	return router
}

// assertNotRPCErrorCode fails when err is a method-not-found RPC error, used to
// prove a method routed into the customize namespace rather than falling
// through to the unknown-method branch.
func assertNotRPCErrorCode(t *testing.T, err error, notWantCode int, method string) {
	t.Helper()
	var rpcErr *rpc.Error
	if errors.As(err, &rpcErr) && rpcErr.Code == notWantCode {
		t.Fatalf("%s: expected routing into customize namespace, got method-not-found", method)
	}
}

func TestCustomizeAgentsList_OnCleanHome(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("YISHAN_HOME", "")
	result, err := agentsList(context.Background())
	if err != nil {
		t.Fatalf("CustomizeAgentsList: %v", err)
	}
	agents := result.Agents
	if len(agents) != 0 {
		t.Fatalf("expected no agents on clean home, got %#v", agents)
	}
}

func TestCustomizeAgentsCreate_MissingContent(t *testing.T) {
	_, err := agentsCreate(
		context.Background(),
		rpc.CustomizeAgentCreateParams{Name: "helper", Description: "d"},
	)
	assertRPCErrorCode(t, err, rpc.CodeInvalidParams)
}

func TestCustomizeAgentsCreate_InvalidName(t *testing.T) {
	_, err := agentsCreate(
		context.Background(),
		rpc.CustomizeAgentCreateParams{Name: "My Agent", Description: "d", Content: "body"},
	)
	assertRPCErrorCode(t, err, rpc.CodeInvalidParams)
}

func TestCustomizeAgentsCreate_ManagedNameRejected(t *testing.T) {
	_, err := agentsCreate(
		context.Background(),
		rpc.CustomizeAgentCreateParams{Name: "general", Description: "d", Content: "body"},
	)
	assertRPCErrorCode(t, err, rpc.CodeInvalidParams)
}

func TestCustomizeAgentsCreate_WritesToolsFrontmatter(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("YISHAN_HOME", "")
	result, err := agentsCreate(context.Background(), rpc.CustomizeAgentCreateParams{
		Name:        "tool-helper",
		Description: "Helper",
		Content:     "# body\n",
		Tools:       []string{"read", "grep"},
	})
	if err != nil {
		t.Fatalf("CustomizeAgentsCreate: %v", err)
	}
	if !result.Created {
		t.Fatalf("expected created response, got %#v", result)
	}
	detail, err := GetPiAgentDetail("tool-helper")
	if err != nil {
		t.Fatalf("GetPiAgentDetail: %v", err)
	}
	if len(detail.Tools) != 2 || detail.Tools[0] != "read" || detail.Tools[1] != "grep" {
		t.Fatalf("expected tools in created agent, got %#v", detail.Tools)
	}
}

func TestCustomizeAgentsRemove_OfficialRejected(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("YISHAN_HOME", "")
	_, err := agentsRemove(context.Background(), rpc.CustomizeAgentNameParams{Name: "general"})
	assertRPCErrorCode(t, err, rpc.CodeInvalidParams)
}

func TestCustomizeAgentsRestore_UserAgentNotManaged(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("YISHAN_HOME", "")
	_, err := agentsRestore(context.Background(), rpc.CustomizeAgentNameParams{Name: "custom-helper"})
	assertRPCErrorCode(t, err, rpc.CodeInvalidParams)
}

func TestCustomizeAgentsDetail_UnknownName(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("YISHAN_HOME", "")
	_, err := agentsDetail(context.Background(), rpc.CustomizeAgentNameParams{Name: "missing-agent"})
	assertRPCErrorCode(t, err, rpc.CodeInvalidParams)
}

func TestCustomize_RoutesAgentsMethods(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("YISHAN_HOME", "")
	router := customizeTestRouter()
	for _, method := range []string{
		rpc.MethodCustomizeAgentsList,
		rpc.MethodCustomizeAgentsDetail,
		rpc.MethodCustomizeAgentsCreate,
		rpc.MethodCustomizeAgentsUpdate,
		rpc.MethodCustomizeAgentsRemove,
		rpc.MethodCustomizeAgentsRestore,
	} {
		_, err := router.Call(context.Background(), nil, method, json.RawMessage(`{}`))
		if err == nil {
			continue
		}
		assertNotRPCErrorCode(t, err, rpc.CodeMethodNotFound, method)
	}
}

func TestCustomizeAgentsUpdate_RejectsStaleContent(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("YISHAN_HOME", "")
	router := customizeTestRouter()
	if err := CreatePiAgent("helper", "Description", "original", "", "", nil); err != nil {
		t.Fatal(err)
	}
	original, err := GetPiAgentDetail("helper")
	if err != nil {
		t.Fatal(err)
	}
	corrected := "---\nname: helper\ndescription: corrected\n---\nCorrected\n"
	if err := UpdatePiAgent("helper", corrected); err != nil {
		t.Fatal(err)
	}
	_, err = router.Call(
		context.Background(), nil,
		rpc.MethodCustomizeAgentsUpdate,
		mustJSON(
			t,
			map[string]any{"name": "helper", "content": original.Content, "expectedOriginalContent": original.Content},
		),
	)
	var rpcErr *rpc.Error
	if !errors.As(err, &rpcErr) || rpcErr.Code != rpc.CodeInvalidParams ||
		rpcErr.Message != ErrStaleAgentDefinition.Error() {
		t.Fatalf("expected stale invalid-params error, got %v", err)
	}
	detail, err := GetPiAgentDetail("helper")
	if err != nil {
		t.Fatal(err)
	}
	if detail.Content != corrected {
		t.Errorf("corrected content overwritten: %q", detail.Content)
	}
	result, err := router.Call(
		context.Background(), nil,
		rpc.MethodCustomizeAgentsUpdate,
		mustJSON(
			t,
			map[string]any{"name": "helper", "content": original.Content, "expectedOriginalContent": corrected},
		),
	)
	if err != nil {
		t.Fatal(err)
	}
	payload, ok := result.(rpc.UpdatedResult)
	if !ok || !payload.Updated {
		t.Fatalf("unexpected update result: %#v", result)
	}
	detail, err = GetPiAgentDetail("helper")
	if err != nil {
		t.Fatal(err)
	}
	if detail.Content != original.Content {
		t.Fatalf("updated content = %q", detail.Content)
	}
}
