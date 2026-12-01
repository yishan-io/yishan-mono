package localtask

import (
	"encoding/json"
	"testing"
)

func TestLocalTaskUpdateLinkStatusParams_DecodeTypedStatus(t *testing.T) {
	var params LocalTaskUpdateLinkStatusParams
	if err := json.Unmarshal([]byte(`{"linkId":"link-1","status":"cancelled"}`), &params); err != nil {
		t.Fatal(err)
	}
	if params.LinkID != "link-1" || params.Status != StatusCancelled {
		t.Fatalf("params = %#v", params)
	}
}

func TestLocalTaskContextDetails_UsesExistingDocumentFields(t *testing.T) {
	details := ContextDetails{
		Directory: "/context/task-1",
		Files:     []ContextFile{{Name: "plan.md", Path: "/context/task-1/plan.md"}},
	}
	encoded, err := json.Marshal(details)
	if err != nil {
		t.Fatal(err)
	}
	want := `{"directory":"/context/task-1","files":[{"name":"plan.md","path":"/context/task-1/plan.md"}]}`
	if string(encoded) != want {
		t.Fatalf("encoded details = %s, want %s", encoded, want)
	}
}

func TestLocalTaskWirePayloads_MatchDesktopContract(t *testing.T) {
	projectID := "project-1"
	completedAt := "2026-08-25"
	unlinkedAt := "2026-08-26"
	payloads := []struct {
		name     string
		value    any
		expected string
	}{
		{
			name: "task with tags",
			value: Task{
				ID:          "task-1",
				ProjectID:   &projectID,
				Title:       "Imported",
				Description: "Legacy metadata",
				Status:      StatusDone,
				Priority:    PriorityMedium,
				CreatedAt:   "2026-08-24",
				UpdatedAt:   "2026-08-26",
				CompletedAt: &completedAt,
				Tags:        []string{"first", "second"},
				TagRefs:     []TagRef{},
			},
			expected: `{"id":"task-1","projectId":"project-1","title":"Imported","description":"Legacy metadata","status":"done","priority":"medium","createdAt":"2026-08-24","updatedAt":"2026-08-26","completedAt":"2026-08-25","hasActiveWorkspace":false,"tags":["first","second"],"tagRefs":[]}`,
		},
		{
			name: "task without tags",
			value: Task{
				ID:       "task-2",
				Title:    "Empty",
				Status:   StatusProgressing,
				Priority: PriorityMedium,
				Tags:     []string{},
				TagRefs:  []TagRef{},
			},
			expected: `{"id":"task-2","projectId":null,"title":"Empty","description":"","status":"progressing","priority":"medium","createdAt":"","updatedAt":"","completedAt":null,"hasActiveWorkspace":false,"tags":[],"tagRefs":[]}`,
		},
		{
			name: "workspace link",
			value: WorkspaceLink{
				ID:          "link-1",
				LocalTaskID: "task-1",
				WorkspaceID: "workspace-1",
				Status:      StatusDone,
				LinkedAt:    "2026-08-24",
				UnlinkedAt:  &unlinkedAt,
			},
			expected: `{"id":"link-1","localTaskId":"task-1","workspaceId":"workspace-1","status":"done","linkedAt":"2026-08-24","unlinkedAt":"2026-08-26"}`,
		},
	}
	for _, payload := range payloads {
		t.Run(payload.name, func(t *testing.T) {
			encoded, err := json.Marshal(payload.value)
			if err != nil {
				t.Fatal(err)
			}
			if string(encoded) != payload.expected {
				t.Fatalf("encoded payload = %s, want %s", encoded, payload.expected)
			}
		})
	}
}

func TestLocalTaskTagParams_PreserveExplicitEmptyUpdate(t *testing.T) {
	var create LocalTaskCreateParams
	if err := json.Unmarshal([]byte(`{"title":"Tagged","tags":["first"]}`), &create); err != nil {
		t.Fatal(err)
	}
	if len(create.Tags) != 1 || create.Tags[0] != "first" {
		t.Fatalf("create tags = %#v", create.Tags)
	}

	var update LocalTaskUpdateParams
	if err := json.Unmarshal([]byte(`{"id":"task-1","tags":[],"tagRefs":[]}`), &update); err != nil {
		t.Fatal(err)
	}
	if update.Tags == nil || len(*update.Tags) != 0 {
		t.Fatalf("update tags = %#v, want explicit empty", update.Tags)
	}
}

func TestLocalTaskListParams_DecodeMultipleStatuses(t *testing.T) {
	var params LocalTaskListParams
	if err := json.Unmarshal([]byte(`{"status":["new","done"]}`), &params); err != nil {
		t.Fatalf("decode statuses: %v", err)
	}
	if len(params.Statuses) != 2 || params.Statuses[0] != StatusNew ||
		params.Statuses[1] != StatusDone {
		t.Fatalf("statuses = %#v", params.Statuses)
	}
}

func TestLocalTaskListParams_RejectsEmptyAndExcessiveStatusArrays(t *testing.T) {
	tests := []struct {
		name    string
		payload string
	}{
		{name: "empty", payload: `{"status":[]}`},
		{name: "excessive", payload: `{"status":["new","progressing","done","cancelled","new"]}`},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			var params LocalTaskListParams
			if err := json.Unmarshal([]byte(test.payload), &params); err == nil {
				t.Fatalf("decode %s status array succeeded", test.name)
			}
		})
	}
}

func TestLocalTaskListParams_NormalizesDuplicateStatuses(t *testing.T) {
	var params LocalTaskListParams
	if err := json.Unmarshal([]byte(`{"status":["new","done","new"]}`), &params); err != nil {
		t.Fatalf("decode statuses: %v", err)
	}
	if got, want := params.Statuses, []Status{
		StatusNew,
		StatusDone,
	}; len(got) != len(want) || got[0] != want[0] ||
		got[1] != want[1] {
		t.Fatalf("statuses = %#v, want %#v", got, want)
	}
}

func TestLocalTaskSearchParams_DecodeStatusFilterForms(t *testing.T) {
	tests := []struct {
		name       string
		payload    string
		wantStatus *Status
		wantMany   []Status
	}{
		{
			name:     "array",
			payload:  `{"query":"release","status":["new","done"],"projectId":"project-1","priority":"high","workspaceId":"workspace-1","tags":["urgent"],"tagIds":["tag-1"]}`,
			wantMany: []Status{StatusNew, StatusDone},
		},
		{
			name:       "legacy scalar",
			payload:    `{"query":"release","status":"done","projectId":"project-1","priority":"high","workspaceId":"workspace-1","tags":["urgent"],"tagIds":["tag-1"]}`,
			wantStatus: statusPointer(StatusDone),
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			var params LocalTaskSearchParams
			if err := json.Unmarshal([]byte(test.payload), &params); err != nil {
				t.Fatal(err)
			}
			assertDecodedTaskFilters(t, params.LocalTaskListParams, test.wantStatus, test.wantMany)
			if params.Query != "release" {
				t.Fatalf("query = %q", params.Query)
			}
		})
	}
}

func TestLocalTaskListProjectionParams_DecodeStatusFilterForms(t *testing.T) {
	tests := []struct {
		name       string
		payload    string
		wantStatus *Status
		wantMany   []Status
	}{
		{
			name:     "array",
			payload:  `{"query":"release","offset":20,"limit":10,"status":["new","done"],"projectId":"project-1","priority":"high","workspaceId":"workspace-1","tags":["urgent"],"tagIds":["tag-1"]}`,
			wantMany: []Status{StatusNew, StatusDone},
		},
		{
			name:       "legacy scalar",
			payload:    `{"query":"release","offset":20,"limit":10,"status":"done","projectId":"project-1","priority":"high","workspaceId":"workspace-1","tags":["urgent"],"tagIds":["tag-1"]}`,
			wantStatus: statusPointer(StatusDone),
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			var params LocalTaskListProjectionParams
			if err := json.Unmarshal([]byte(test.payload), &params); err != nil {
				t.Fatal(err)
			}
			assertDecodedTaskFilters(t, params.LocalTaskListParams, test.wantStatus, test.wantMany)
			if params.Query != "release" || params.Offset != 20 || params.Limit != 10 {
				t.Fatalf("projection = %#v", params)
			}
		})
	}
}

func assertDecodedTaskFilters(
	t *testing.T,
	params LocalTaskListParams,
	wantStatus *Status,
	wantMany []Status,
) {
	t.Helper()
	if params.ProjectID == nil || *params.ProjectID != "project-1" || params.Priority == nil ||
		*params.Priority != PriorityHigh ||
		params.WorkspaceID == nil ||
		*params.WorkspaceID != "workspace-1" ||
		len(params.Tags) != 1 ||
		params.Tags[0] != "urgent" ||
		len(params.TagIDs) != 1 ||
		params.TagIDs[0] != "tag-1" {
		t.Fatalf("filters = %#v", params)
	}
	if (params.Status == nil) != (wantStatus == nil) || params.Status != nil && *params.Status != *wantStatus {
		t.Fatalf("status = %#v, want %#v", params.Status, wantStatus)
	}
	if len(params.Statuses) != len(wantMany) {
		t.Fatalf("statuses = %#v, want %#v", params.Statuses, wantMany)
	}
	for index, status := range wantMany {
		if params.Statuses[index] != status {
			t.Fatalf("statuses = %#v, want %#v", params.Statuses, wantMany)
		}
	}
}

func statusPointer(status Status) *Status { return &status }
