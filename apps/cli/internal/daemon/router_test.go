package daemon

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
	localtaskstore "yishan/apps/cli/internal/localtask/store"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	"github.com/google/uuid"

	"yishan/apps/cli/internal/account"
	"yishan/apps/cli/internal/agent/catalog"
	nodeagent "yishan/apps/cli/internal/agent/pi/chat"
	"yishan/apps/cli/internal/clitools"
	"yishan/apps/cli/internal/cloudapi"
	eventbus "yishan/apps/cli/internal/events"
	domain "yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/rpc"
)

func TestLocalTaskMethods_RoutesLocalTaskMethods(t *testing.T) {
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	workspaceStore := workspacestore.NewWorkspaceStore(database)
	if err := workspaceStore.Create(context.Background(), &workspace.Record{
		ID: "workspace-1", Kind: "folder", Status: "active", LocalPath: t.TempDir(), State: "active",
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	localTaskService := domain.NewService(domain.Deps{
		Repository: localtaskstore.NewLocalTaskStore(
			database,
		),
		WorkspaceLookup: workspaceStore,
		KeyAllocator:    routerTestKeyAllocator{},
	})
	router := rpc.NewRouter()
	localTaskService.Register(router)

	createdValue, err := router.Call(
		context.Background(),
		&rpc.Connection{},
		rpc.MethodLocalTaskCreate,
		json.RawMessage(`{"id":"../../caller-id","title":"Routed"}`),
	)
	if err != nil {
		t.Fatalf("Call: %v", err)
	}
	created := createdValue.(domain.Task)
	if created.Title != "Routed" || created.ID == "../../caller-id" {
		t.Fatalf("created task = %#v", created)
	}
	if _, err := uuid.Parse(created.ID); err != nil {
		t.Fatalf("generated task ID %q is not a UUID: %v", created.ID, err)
	}
	if created.Tags == nil {
		t.Fatalf("created tags = nil, want non-nil empty array")
	}
	tagsValue, err := router.Call(
		context.Background(),
		&rpc.Connection{},
		rpc.MethodLocalTaskListTags,
		json.RawMessage(`{}`),
	)
	if err != nil {
		t.Fatalf("list tags: %v", err)
	}
	tags := tagsValue.([]string)
	if tags == nil || len(tags) != 0 {
		t.Fatalf("list tags = %#v, want non-nil empty array", tags)
	}
	encodedTags, err := json.Marshal(tags)
	if err != nil || string(encodedTags) != `[]` {
		t.Fatalf("list tags JSON = %s, %v; want []", encodedTags, err)
	}
	_, err = router.Call(context.Background(), &rpc.Connection{}, rpc.MethodLocalTaskUpdate,
		json.RawMessage(`{"id":"`+created.ID+`","tags":["First"]}`))
	if err != nil {
		t.Fatalf("add tag: %v", err)
	}
	catalogValue, err := router.Call(
		context.Background(),
		&rpc.Connection{},
		rpc.MethodLocalTaskListTagCatalog,
		json.RawMessage(`{}`),
	)
	if err != nil {
		t.Fatalf("list tag catalog: %v", err)
	}
	catalog := catalogValue.([]domain.Tag)
	if len(catalog) != 1 || catalog[0].Key != "first" || catalog[0].Color != nil {
		t.Fatalf("tag catalog = %#v", catalog)
	}
	updatedTagValue, err := router.Call(context.Background(), &rpc.Connection{}, rpc.MethodLocalTaskUpdateTagColor,
		json.RawMessage(`{"id":"`+catalog[0].ID+`","color":"#3B82F6"}`))
	if err != nil {
		t.Fatalf("update tag color: %v", err)
	}
	updatedTag := updatedTagValue.(domain.Tag)
	if updatedTag.Color == nil || *updatedTag.Color != "#3B82F6" {
		t.Fatalf("updated tag = %#v", updatedTag)
	}
	for _, params := range []json.RawMessage{
		json.RawMessage(`{"id":"` + catalog[0].ID + `"}`),
		json.RawMessage(`{"id":"` + catalog[0].ID + `","color":1}`),
		json.RawMessage(`{"id":"` + catalog[0].ID + `","color":false}`),
	} {
		_, err = router.Call(context.Background(), &rpc.Connection{}, rpc.MethodLocalTaskUpdateTagColor, params)
		if err == nil {
			t.Fatalf("invalid tag color params %s succeeded", params)
		}
		if mapped := rpc.MapRPCError(err); mapped == nil || mapped.Code != rpc.CodeInvalidParams {
			t.Fatalf("invalid tag color params %s error = %v, mapped = %#v", params, err, mapped)
		}
	}
	clearedTagValue, err := router.Call(context.Background(), &rpc.Connection{}, rpc.MethodLocalTaskUpdateTagColor,
		json.RawMessage(`{"id":"`+catalog[0].ID+`","color":null}`))
	if err != nil {
		t.Fatalf("clear tag color: %v", err)
	}
	if clearedTag := clearedTagValue.(domain.Tag); clearedTag.Color != nil {
		t.Fatalf("cleared tag = %#v", clearedTag)
	}
	catalogValue, err = router.Call(
		context.Background(),
		&rpc.Connection{},
		rpc.MethodLocalTaskListTagCatalog,
		json.RawMessage(`{}`),
	)
	if err != nil {
		t.Fatalf("list cleared tag catalog: %v", err)
	}
	if catalog = catalogValue.([]domain.Tag); len(catalog) != 1 || catalog[0].Color != nil {
		t.Fatalf("cleared tag catalog = %#v", catalog)
	}
	if _, err := localtaskstore.NewLocalTaskStore(database).
		Get(context.Background(), "../../caller-id"); !errors.Is(
		err,
		domain.ErrTaskNotFound,
	) {
		t.Fatalf("caller task ID lookup error = %v, want task not found", err)
	}
	contextValue, err := router.Call(context.Background(), &rpc.Connection{}, rpc.MethodLocalTaskGetContextDetails,
		json.RawMessage(`{"id":"`+created.ID+`"}`))
	if err != nil {
		t.Fatalf("get context details: %v", err)
	}
	details := contextValue.(domain.ContextDetails)
	if details.Directory == "" || len(details.Files) != 0 {
		t.Fatalf("context details = %#v", details)
	}
	linkedValue, err := router.Call(context.Background(), &rpc.Connection{}, rpc.MethodLocalTaskLinkWorkspace,
		json.RawMessage(`{"taskId":"`+created.ID+`","workspaceId":"workspace-1"}`))
	if err != nil {
		t.Fatalf("link workspace: %v", err)
	}
	link := linkedValue.(domain.WorkspaceLink)
	_, err = router.Call(context.Background(), &rpc.Connection{}, rpc.MethodLocalTaskUpdateWorkspaceLinkStatus,
		json.RawMessage(`{"linkId":"`+link.ID+`","status":"invalid"}`))
	if mapped := rpc.MapRPCError(err); mapped == nil || mapped.Code != rpc.CodeInvalidParams {
		t.Fatalf("update invalid link status error = %v, mapped = %#v", err, mapped)
	}
	if _, err := router.Call(context.Background(), &rpc.Connection{}, rpc.MethodLocalTaskUnlinkWorkspace,
		json.RawMessage(`{"linkId":"`+link.ID+`"}`)); err != nil {
		t.Fatalf("unlink workspace: %v", err)
	}
	for _, status := range []domain.Status{domain.StatusCancelled, domain.StatusDone} {
		_, err = router.Call(context.Background(), &rpc.Connection{}, rpc.MethodLocalTaskUpdateWorkspaceLinkStatus,
			json.RawMessage(`{"linkId":"`+link.ID+`","status":"`+string(status)+`"}`))
		if mapped := rpc.MapRPCError(err); mapped == nil || mapped.Code != rpc.CodeInvalidParams {
			t.Fatalf("update unlinked link to %q error = %v, mapped = %#v", status, err, mapped)
		}
	}
	createdTagValue, err := router.Call(context.Background(), &rpc.Connection{}, rpc.MethodLocalTaskCreateTag,
		json.RawMessage(`{"name":"Second"}`))
	if err != nil {
		t.Fatalf("create stable tag: %v", err)
	}
	createdTag := createdTagValue.(domain.Tag)
	renamedTagValue, err := router.Call(context.Background(), &rpc.Connection{}, rpc.MethodLocalTaskRenameTag,
		json.RawMessage(`{"id":"`+createdTag.ID+`","name":"First"}`))
	if err != nil {
		t.Fatalf("merge stable tags: %v", err)
	}
	renamedTag := renamedTagValue.(domain.LocalTaskRenameTagResult)
	if renamedTag.Tag.ID != catalog[0].ID || renamedTag.RemovedTagID == nil ||
		*renamedTag.RemovedTagID != createdTag.ID {
		t.Fatalf("merge response = %#v", renamedTag)
	}
	for _, staleMutation := range []struct {
		method string
		params json.RawMessage
	}{
		{rpc.MethodLocalTaskRenameTag, json.RawMessage(`{"id":"` + createdTag.ID + `","name":"Renamed"}`)},
		{rpc.MethodLocalTaskUpdateTagColor, json.RawMessage(`{"id":"` + createdTag.ID + `","color":"#3B82F6"}`)},
		{rpc.MethodLocalTaskDeleteTag, json.RawMessage(`{"id":"` + createdTag.ID + `"}`)},
	} {
		if _, err := router.Call(
			context.Background(),
			&rpc.Connection{},
			staleMutation.method,
			staleMutation.params,
		); err == nil ||
			rpc.MapRPCError(err).Code != rpc.CodeNotFound {
			t.Fatalf("%s stale tag ID error = %v", staleMutation.method, err)
		}
	}
	deletedTagValue, err := router.Call(context.Background(), &rpc.Connection{}, rpc.MethodLocalTaskDeleteTag,
		json.RawMessage(`{"id":"`+catalog[0].ID+`"}`))
	if err != nil || deletedTagValue.(domain.LocalTaskDeleteTagResult).DeletedTagID != catalog[0].ID {
		t.Fatalf("delete stable tag response = %#v, %v", deletedTagValue, err)
	}
	history, err := localtaskstore.NewLocalTaskStore(database).ListTaskLinks(context.Background(), created.ID)
	if err != nil || len(history) != 1 || history[0].Status != domain.StatusCancelled || history[0].UnlinkedAt == nil {
		t.Fatalf("unlinked repository history = %#v, %v", history, err)
	}
}

type routerTestKeyAllocator struct{}

func (routerTestKeyAllocator) AllocateTaskKey(
	_ context.Context,
	request domain.KeyAllocationRequest,
) (string, error) {
	return fmt.Sprintf("TASK-%s", request.TaskID), nil
}

func TestAccountMethods_AuthRoundTripUsesTypedWireShapes(t *testing.T) {
	cfg := &config.Config{ConfigPath: filepath.Join(t.TempDir(), "credential.yaml")}
	service := account.New(cfg)
	router := rpc.NewRouter()
	service.Register(router)
	expiry := time.Now().Add(time.Hour).UTC().Format(time.RFC3339)
	payload, err := json.Marshal(cloudapi.TokenUpdate{AccessToken: " test-access ", AccessTokenExpiresAt: expiry})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := router.Call(context.Background(), nil, rpc.MethodAppPersistAuthTokens, payload); err != nil {
		t.Fatal(err)
	}
	got, err := router.Call(context.Background(), nil, rpc.MethodAppGetAccessToken, nil)
	if err != nil || got != (account.AccessTokenResult{AccessToken: "test-access", AccessTokenExpiresAt: expiry}) {
		t.Fatal("access-token round trip did not preserve the typed response")
	}
	for _, method := range []string{rpc.MethodAppLogout, rpc.MethodAppReloadAuthConfig} {
		got, err := router.Call(context.Background(), nil, method, nil)
		if err != nil || got != (rpc.OKResult{OK: true}) {
			t.Fatalf("%s: acknowledgement = %#v, %v", method, got, err)
		}
	}
	status, err := router.Call(context.Background(), nil, rpc.MethodAppCheckAuthStatus, nil)
	if err != nil {
		t.Fatal(err)
	}
	wire, err := json.Marshal(status)
	if err != nil || string(wire) != `{"authenticated":false}` {
		t.Fatalf("logged-out status = %s, %v", wire, err)
	}
}

func TestMemoryMethods_MissingServiceAndRemovedEndpoints(t *testing.T) {
	router := rpc.NewRouter()
	(*memory.Service)(nil).RegisterConfigRPC(router, nil)
	for _, test := range []struct {
		method string
		params json.RawMessage
	}{
		{rpc.MethodMemoryGetConfig, nil},
		{rpc.MethodMemoryUpdateConfig, json.RawMessage(`{"enabled":true,"model":"test"}`)},
	} {
		_, err := router.Call(context.Background(), nil, test.method, test.params)
		if mapped := rpc.MapRPCError(err); mapped == nil || mapped.Code != rpc.CodeServerError ||
			mapped.Message != "memory service not available" {
			t.Fatalf("%s missing service: %v", test.method, err)
		}
	}
	for _, method := range []string{"memory.search", "memory.reconcile", "memory.status"} {
		_, err := router.Call(context.Background(), nil, method, nil)
		if mapped := rpc.MapRPCError(err); mapped == nil || mapped.Code != rpc.CodeMethodNotFound {
			t.Fatalf("removed %s: %v", method, err)
		}
	}
}

func TestHostRPC_RejectMissingRequiredValues(t *testing.T) {
	router := rpc.NewRouter()
	(*catalog.Service)(nil).Register(router)
	clitools.Register(router)
	(*account.Session)(nil).Register(router)
	for _, test := range []struct{ method, params string }{
		{rpc.MethodAgentListModels, `{}`},
		{rpc.MethodAgentListModels, `{"agentKind":" "}`},
		{rpc.MethodCLIToolInstall, `{"toolId":""}`},
		{rpc.MethodAppPersistAuthTokens, `{"accessToken":" "}`},
	} {
		_, err := router.Call(context.Background(), nil, test.method, json.RawMessage(test.params))
		if mapped := rpc.MapRPCError(err); mapped == nil || mapped.Code != rpc.CodeInvalidParams {
			t.Fatalf("%s %s: %v", test.method, test.params, err)
		}
	}
}

func TestHostRPC_RegistersRetainedMethodsAndRemovesUnusedOnes(t *testing.T) {
	router := rpc.NewRouter()
	registerHostRPC(router, nil)
	(*catalog.Service)(nil).Register(router)
	clitools.Register(router)
	(*account.Session)(nil).Register(router)
	registered := map[string]bool{}
	for _, method := range router.Methods() {
		registered[method.Name] = method.Result != nil
	}
	for _, name := range []string{
		rpc.MethodDaemonPing, rpc.MethodFrontendEventsStream, rpc.MethodAgentListModels,
		rpc.MethodCLIToolListStatuses, rpc.MethodCLIToolInstall, rpc.MethodCLIToolUninstall,
		rpc.MethodAppPersistAuthTokens, rpc.MethodAppGetAccessToken, rpc.MethodAppCheckAuthStatus,
		rpc.MethodAppLogout, rpc.MethodAppReloadAuthConfig,
	} {
		if !registered[name] {
			t.Errorf("missing typed method %s", name)
		}
	}
	for _, name := range []string{"agent.listDetectionStatuses", "integration.githubStatus", "tokenUsage.debugState"} {
		_, err := router.Call(context.Background(), nil, name, nil)
		if mapped := rpc.MapRPCError(err); mapped == nil || mapped.Code != rpc.CodeMethodNotFound {
			t.Errorf("removed %s: %v", name, err)
		}
	}
}

func TestHostRPC_EventStreamAcceptsMissingParamsAndClosedConnection(t *testing.T) {
	router := rpc.NewRouter()
	registerHostRPC(router, eventbus.NewHub())
	connection := rpc.NewConnection(nil)
	connection.Close()
	got, err := router.Call(context.Background(), connection, rpc.MethodFrontendEventsStream, nil)
	if err != nil || got != (FrontendEventsStreamResult{Subscribed: true}) {
		t.Fatalf("stream acknowledgement = %#v, %v", got, err)
	}
}

func TestMethodTable_AgentNamespacesHaveConcreteResults(t *testing.T) {
	count := 0
	for _, method := range MethodTable() {
		if !strings.HasPrefix(method.Name, "pi.") && !strings.HasPrefix(method.Name, "skill.") &&
			!strings.HasPrefix(method.Name, "customize.") {
			continue
		}
		count++
		if method.Result == nil || method.Result.Kind() == reflect.Interface {
			t.Errorf("%s has no concrete result: %v", method.Name, method.Result)
		}
	}
	if count != 28 {
		t.Fatalf("agent methods = %d, want 28", count)
	}
	router := rpc.NewRouter()
	(*nodeagent.Service)(nil).Register(router)
	_, err := router.Call(context.Background(), nil, "skill.info", nil)
	if mapped := rpc.MapRPCError(err); mapped == nil || mapped.Code != rpc.CodeMethodNotFound {
		t.Fatalf("removed skill.info: %v", err)
	}
}

func TestMethodTable_RegistersLocalTaskMethods(t *testing.T) {
	count := 0
	router := rpc.NewRouter()
	domain.NewService(domain.Deps{}).Register(router)
	for _, method := range router.Methods() {
		if !strings.HasPrefix(method.Name, "localTask.") {
			continue
		}
		count++
		if method.Params == nil || method.Result == nil {
			t.Errorf("missing types for %s: %+v", method.Name, method)
		}
		_, err := router.Call(context.Background(), &rpc.Connection{}, method.Name, json.RawMessage(`{`))
		if mapped := rpc.MapRPCError(err); mapped == nil || mapped.Code != rpc.CodeInvalidParams {
			t.Errorf("%s malformed params: %v", method.Name, err)
		}
	}
	if count != 25 {
		t.Fatalf("registered %d localTask methods, want 25", count)
	}
}

func TestLocalTaskMethods_UpdateTagColorPreservesPresenceValidation(t *testing.T) {
	service := domain.NewService(domain.Deps{})
	router := rpc.NewRouter()
	service.Register(router)
	for _, test := range []struct{ payload, message string }{
		{`{"id":"tag-1"}`, "missing color"},
		{`{"id":42}`, "missing color"},
		{`{"color":17}`, "exactly one tag selector is required"},
		{`{"id":42,"color":17,"customColor":true}`, "customColor is not a valid parameter; use color"},
		{`null`, "missing color"},
		{`{"color":null}`, "exactly one tag selector is required"},
		{`{"id":"tag-1","tag":"stale","color":null}`, "exactly one tag selector is required"},
		{`{"id":null,"key":"tag-1","color":null}`, "exactly one tag selector is required"},
		{`{"id":"tag-1","color":null,"customColor":"#123456"}`, "customColor is not a valid parameter; use color"},
		{`{"key":"first","color":"#AABBCC","customColor":null}`, "customColor is not a valid parameter; use color"},
	} {
		t.Run(test.payload, func(t *testing.T) {
			_, err := router.Call(context.Background(), &rpc.Connection{}, rpc.MethodLocalTaskUpdateTagColor,
				json.RawMessage(test.payload))
			mapped := rpc.MapRPCError(err)
			if mapped == nil || mapped.Code != rpc.CodeInvalidParams || mapped.Message != test.message {
				t.Fatalf("error = %#v, want invalid params %q", mapped, test.message)
			}
		})
	}
}

func TestMethodTable_RegistersTerminalMethods(t *testing.T) {
	want := map[string]bool{
		rpc.MethodTerminalStart: false, rpc.MethodTerminalSend: false, rpc.MethodTerminalRead: false,
		rpc.MethodTerminalStop: false, rpc.MethodTerminalKillProcess: false, rpc.MethodTerminalListSessions: false,
		rpc.MethodTerminalListPorts: false, rpc.MethodTerminalResize: false, rpc.MethodTerminalSubscribe: false,
		rpc.MethodTerminalUnsubscribe: false,
	}
	for _, method := range MethodTable() {
		if _, ok := want[method.Name]; ok {
			if method.Result == nil || (method.Name != rpc.MethodTerminalListPorts && method.Params == nil) {
				t.Errorf("missing type for %s: %+v", method.Name, method)
			}
			want[method.Name] = true
		}
	}
	for name, found := range want {
		if !found {
			t.Errorf("missing terminal method %s", name)
		}
	}
}
