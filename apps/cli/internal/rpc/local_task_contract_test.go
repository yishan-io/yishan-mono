package rpc_test

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/rpc"
)

type localTaskContractFixture struct {
	Requests []localTaskContractRequest `json:"requests"`
	TagCases []localTaskContractTagCase `json:"tagCases"`
}

type localTaskContractRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      int             `json:"id"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params"`
	Result  json.RawMessage `json:"result"`
}

type localTaskContractTagCase struct {
	Name    string          `json:"name"`
	Params  json.RawMessage `json:"params"`
	HasTags bool            `json:"hasTags"`
}

func TestLocalTaskRPCContractFixture_UsesActualMethodsAndExactPayloads(t *testing.T) {
	fixture := readLocalTaskContractFixture(t)
	methods := []string{
		rpc.MethodLocalTaskCreate,
		rpc.MethodLocalTaskGet,
		rpc.MethodLocalTaskGetDetails,
		rpc.MethodLocalTaskList,
		rpc.MethodLocalTaskListProjection,
		rpc.MethodLocalTaskUpdate,
		rpc.MethodLocalTaskUpdate,
		rpc.MethodLocalTaskSearch,
		rpc.MethodLocalTaskGetContextDetails,
		rpc.MethodLocalTaskListTagCatalog,
		rpc.MethodLocalTaskUpdateTagColor,
		rpc.MethodLocalTaskUpdateTagColor,
		rpc.MethodLocalTaskCreateTag,
		rpc.MethodLocalTaskRenameTag,
		rpc.MethodLocalTaskDeleteTag,
	}
	if len(fixture.Requests) != len(methods) {
		t.Fatalf("fixture requests = %d, want %d", len(fixture.Requests), len(methods))
	}
	for index, request := range fixture.Requests {
		t.Run(request.Method, func(t *testing.T) {
			if request.JSONRPC != "2.0" || request.ID != 1 || request.Method != methods[index] {
				t.Fatalf("request envelope = %#v, want method %q", request, methods[index])
			}
			assertLocalTaskContractPayload(t, request.Method, request.Params)
			assertLocalTaskContractResult(t, request.Method, request.Result)
		})
	}
}

func TestLocalTaskRPCContractFixture_PreservesOmittedAndEmptyUpdateTags(t *testing.T) {
	fixture := readLocalTaskContractFixture(t)
	for _, tagCase := range fixture.TagCases {
		t.Run(tagCase.Name, func(t *testing.T) {
			var update localtask.LocalTaskUpdateParams
			if err := json.Unmarshal(tagCase.Params, &update); err != nil {
				t.Fatal(err)
			}
			if (update.Tags != nil) != tagCase.HasTags {
				t.Fatalf("tags present = %t, want %t", update.Tags != nil, tagCase.HasTags)
			}
			if tagCase.Name == "empty references" && (update.TagRefs == nil || len(*update.TagRefs) != 0) {
				t.Fatalf("tag references = %#v, want explicit empty", update.TagRefs)
			}
			assertExactJSON(t, tagCase.Params, update)
		})
	}
}

func assertLocalTaskContractPayload(t *testing.T, method string, payload json.RawMessage) {
	t.Helper()
	switch method {
	case rpc.MethodLocalTaskCreate:
		assertExactJSON(t, payload, localtask.LocalTaskCreateParams{})
	case rpc.MethodLocalTaskGet, rpc.MethodLocalTaskGetDetails, rpc.MethodLocalTaskGetContextDetails:
		assertExactJSON(t, payload, localtask.LocalTaskIDParams{})
	case rpc.MethodLocalTaskList:
		assertExactJSON(t, payload, localtask.LocalTaskListParams{})
	case rpc.MethodLocalTaskListProjection:
		assertExactJSON(t, payload, localtask.LocalTaskListProjectionParams{})
	case rpc.MethodLocalTaskUpdate:
		assertExactJSON(t, payload, localtask.LocalTaskUpdateParams{})
	case rpc.MethodLocalTaskSearch:
		assertExactJSON(t, payload, localtask.LocalTaskSearchParams{})
	case rpc.MethodLocalTaskListTagCatalog:
		assertExactJSON(t, payload, struct{}{})
	case rpc.MethodLocalTaskUpdateTagColor:
		assertExactJSON(t, payload, localtask.LocalTaskUpdateTagColorParams{})
	case rpc.MethodLocalTaskCreateTag:
		assertExactJSON(t, payload, localtask.LocalTaskCreateTagParams{})
	case rpc.MethodLocalTaskRenameTag:
		assertExactJSON(t, payload, localtask.LocalTaskRenameTagParams{})
	case rpc.MethodLocalTaskDeleteTag:
		assertExactJSON(t, payload, localtask.LocalTaskDeleteTagParams{})
	default:
		t.Fatalf("unsupported fixture method %q", method)
	}
}

func assertLocalTaskContractResult(t *testing.T, method string, payload json.RawMessage) {
	t.Helper()
	switch method {
	case rpc.MethodLocalTaskCreate, rpc.MethodLocalTaskGet, rpc.MethodLocalTaskUpdate:
		assertExactJSON(t, payload, localtask.Task{})
	case rpc.MethodLocalTaskGetDetails:
		assertExactJSON(t, payload, localtask.Details{})
	case rpc.MethodLocalTaskList:
		assertExactJSON(t, payload, []localtask.Task{})
	case rpc.MethodLocalTaskListProjection:
		assertExactJSON(t, payload, localtask.ListProjection{})
	case rpc.MethodLocalTaskSearch:
		assertExactJSON(t, payload, []localtask.SearchResult{})
	case rpc.MethodLocalTaskGetContextDetails:
		assertExactJSON(t, payload, localtask.ContextDetails{})
	case rpc.MethodLocalTaskListTagCatalog:
		assertExactJSON(t, payload, []localtask.Tag{})
	case rpc.MethodLocalTaskUpdateTagColor, rpc.MethodLocalTaskCreateTag:
		assertExactJSON(t, payload, localtask.Tag{})
	case rpc.MethodLocalTaskRenameTag:
		assertExactJSON(t, payload, localtask.LocalTaskRenameTagResult{})
	case rpc.MethodLocalTaskDeleteTag:
		assertExactJSON(t, payload, localtask.LocalTaskDeleteTagResult{})
	default:
		t.Fatalf("unsupported fixture method %q", method)
	}
}

func assertExactJSON[T any](t *testing.T, expected json.RawMessage, decoded T) {
	t.Helper()
	if err := json.Unmarshal(expected, &decoded); err != nil {
		t.Fatal(err)
	}
	actual, err := json.Marshal(decoded)
	if err != nil {
		t.Fatal(err)
	}
	if string(actual) != string(expected) {
		t.Fatalf("decoded JSON = %s, want %s", actual, expected)
	}
}

func readLocalTaskContractFixture(t *testing.T) localTaskContractFixture {
	t.Helper()
	fixturePath := filepath.Join("..", "..", "..", "..", "fixtures", "local-task-rpc-contract.json")
	contents, err := os.ReadFile(fixturePath)
	if err != nil {
		t.Fatal(err)
	}
	var fixture localTaskContractFixture
	if err := json.Unmarshal(contents, &fixture); err != nil {
		t.Fatal(err)
	}
	return fixture
}

func TestMapRPCError_LocalTaskDomainErrorsSurviveWrapping(t *testing.T) {
	tests := []struct {
		name string
		err  error
		code int
	}{
		{"invalid task", localtask.ErrInvalidTask, rpc.CodeInvalidParams},
		{"invalid tag", localtask.ErrInvalidTag, rpc.CodeInvalidParams},
		{"invalid link", localtask.ErrInvalidLink, rpc.CodeInvalidParams},
		{"task not found", localtask.ErrTaskNotFound, rpc.CodeNotFound},
		{"link not found", localtask.ErrLinkNotFound, rpc.CodeNotFound},
		{"context unavailable", localtask.ErrContextUnavailable, rpc.CodeNotFound},
		{"invalid tag key", localtask.ErrInvalidTagKey, rpc.CodeInvalidParams},
		{"invalid tag color", localtask.ErrInvalidTagColor, rpc.CodeInvalidParams},
		{"unknown list or search filter tag", localtask.ErrTagNotFound, rpc.CodeNotFound},
		{"invalid document", localtask.ErrInvalidDocument, rpc.CodeInvalidParams},
		{"document not found", localtask.ErrDocumentNotFound, rpc.CodeNotFound},
		{"unsafe context path", localtask.ErrUnsafeContextPath, rpc.CodePathRestricted},
		{"task already exists", localtask.ErrTaskAlreadyExists, rpc.CodeServerError},
		{"key allocation unavailable", localtask.ErrKeyAllocationUnavailable, rpc.CodeServerError},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			err := fmt.Errorf("wrapped: %w", test.err)
			got := rpc.MapRPCError(err)
			if !errors.Is(err, test.err) || got == nil || got.Code != test.code || got.Message != err.Error() {
				t.Fatalf("rpc.MapRPCError(wrapped) = %#v, want code %d and message %q", got, test.code, err.Error())
			}
		})
	}
}
