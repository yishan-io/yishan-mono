package task

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"
	"yishan/apps/cli/cmd/cmdtest"
	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/internal/localtask/taskclient"

	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/rpc"
)

func useFakeTaskDaemon(t *testing.T, client *cmdtest.FakeDaemon) *runner {
	t.Helper()
	return &runner{connect: func(context.Context) (daemonclient.Conn, error) { return client, nil }}
}

func TestResolveTaskScope_PrefersExplicitFlagAndFallsBackToEnvironment(t *testing.T) {
	t.Setenv("YISHAN_PROJECT_ID", "env-project")

	scope, err := resolveTaskScope("flag-project", false)
	if err != nil || scope.ProjectID == nil || *scope.ProjectID != "flag-project" {
		t.Fatalf("explicit scope = %#v, %v", scope, err)
	}

	scope, err = resolveTaskScope("", false)
	if err != nil || scope.ProjectID == nil || *scope.ProjectID != "env-project" {
		t.Fatalf("environment scope = %#v, %v", scope, err)
	}
}

func TestResolveTaskScope_RequiresExplicitGlobalOrProject(t *testing.T) {
	t.Setenv("YISHAN_PROJECT_ID", "")
	if _, err := resolveTaskScope("", false); err == nil {
		t.Fatal("expected missing scope error")
	}
	if _, err := resolveTaskScope("project-1", true); err == nil {
		t.Fatal("expected --global conflict error")
	}
	scope, err := resolveTaskScope("", true)
	if err != nil || scope.ProjectID != nil {
		t.Fatalf("global scope = %#v, %v", scope, err)
	}
	t.Setenv("YISHAN_PROJECT_ID", "env-project")
	scope, err = resolveTaskScope("", true)
	if err != nil || scope.ProjectID != nil {
		t.Fatalf("global scope with environment project = %#v, %v", scope, err)
	}
}

func TestBuildTaskDescription_SectionsAndExclusivity(t *testing.T) {
	r := &runner{}
	command := cmdtest.NewCommand("start", r.runTaskStart, registerTaskStartFlags)
	if err := command.Flags().Set("description", "Plain description"); err != nil {
		t.Fatal(err)
	}
	description, err := buildTaskDescription(command)
	if err != nil || description != "Plain description" {
		t.Fatalf("description = %q, %v", description, err)
	}

	if err := command.Flags().Set("goal", "Repair login"); err != nil {
		t.Fatal(err)
	}
	if _, err := buildTaskDescription(command); err == nil {
		t.Fatal("expected description/sections conflict error")
	}

	command = cmdtest.NewCommand("start", r.runTaskStart, registerTaskStartFlags)
	command.Flags().Set("goal", "Repair login")
	command.Flags().Set("context", "Login fails after upgrade.")
	command.Flags().Set("acceptance-criterion", "Login works")
	description, err = buildTaskDescription(command)
	if err != nil {
		t.Fatalf("buildTaskDescription: %v", err)
	}
	want := "## Goal\n\nRepair login\n\n## Context\n\nLogin fails after upgrade.\n\n" +
		"## Acceptance Criteria\n\n- Login works"
	if description != want {
		t.Fatalf("description = %q, want %q", description, want)
	}
}

func TestBuildTaskUpdateRequest_RejectsDoneAndEmptyUpdates(t *testing.T) {
	r := &runner{}
	command := cmdtest.NewCommand("update", r.runTaskUpdate, registerTaskUpdateFlags)
	if _, err := buildTaskUpdateRequest(command); err == nil {
		t.Fatal("expected empty update error")
	}
	command.Flags().Set("status", "done")
	if _, err := buildTaskUpdateRequest(command); err == nil || !strings.Contains(err.Error(), "task finish") {
		t.Fatalf("done status error = %v", err)
	}
	command.Flags().Set("status", "progressing")
	update, err := buildTaskUpdateRequest(command)
	if err != nil || update.Status == nil || *update.Status != localtask.StatusProgressing {
		t.Fatalf("update = %#v, %v", update, err)
	}
}

func TestBuildTaskUpdateRequest_ExternalURLSetsAndClears(t *testing.T) {
	r := &runner{}
	command := cmdtest.NewCommand("update", r.runTaskUpdate, registerTaskUpdateFlags)
	command.Flags().Set("external-url", "")
	update, err := buildTaskUpdateRequest(command)
	if err != nil || update.ExternalURL == nil || *update.ExternalURL != "" {
		t.Fatalf("clear update = %#v, %v", update, err)
	}
	command.Flags().Set("external-url", "https://github.com/acme/app/issues/7")
	update, err = buildTaskUpdateRequest(command)
	if err != nil || update.ExternalURL == nil || *update.ExternalURL != "https://github.com/acme/app/issues/7" {
		t.Fatalf("set update = %#v, %v", update, err)
	}
}

func TestBuildTaskListRequest_PassesScopeAndRejectsInvalidStatus(t *testing.T) {
	r := &runner{}
	t.Setenv("YISHAN_PROJECT_ID", "env-project")
	command := cmdtest.NewCommand("list", r.runTaskList, registerTaskListFlags)
	command.Flags().Set("status", "new")
	scope, err := readTaskScopeFlags(command)
	if err != nil {
		t.Fatalf("readTaskScopeFlags: %v", err)
	}
	request, err := buildTaskListRequest(command, scope)
	if err != nil || request.ProjectID == nil || *request.ProjectID != "env-project" {
		t.Fatalf("list request = %#v, %v", request, err)
	}
	if len(request.Status) != 1 || request.Status[0] != "new" {
		t.Fatalf("status filter = %#v", request.Status)
	}
	command.Flags().Set("status", "unknown")
	if _, err := buildTaskListRequest(command, scope); err == nil {
		t.Fatal("expected invalid status error")
	}
}

func TestRunTaskList_FiltersTasksOutsideScope(t *testing.T) {
	t.Setenv("YISHAN_PROJECT_ID", "")
	global := scopedTestTask()
	global.ProjectID = nil
	projectTask := scopedTestTask()
	client := &cmdtest.FakeDaemon{Handle: func(method string, _ any, out any) error {
		if method == rpc.MethodLocalTaskList {
			tasks := out.(*[]localtask.Task)
			*tasks = append(*tasks, global, projectTask)
		}
		return nil
	}}
	r := useFakeTaskDaemon(t, client)

	command := cmdtest.NewCommand("list", r.runTaskList, registerTaskListFlags)
	command.Flags().Set("global", "true")
	printed := cmdtest.CaptureStdout(t, func() {
		if err := r.runTaskList(command, nil); err != nil {
			t.Fatalf("runTaskList: %v", err)
		}
	})
	if !strings.Contains(printed, "task-1") || strings.Contains(printed, "project-1") {
		t.Fatalf("global list output = %q", printed)
	}
	request := client.Calls[0].Params.(taskclient.ListRequest)
	if request.ProjectID != nil {
		t.Fatalf("global request project = %v", *request.ProjectID)
	}
}

func TestClassifyError_MapsUsageValidationAndServerCodes(t *testing.T) {
	if code := cmdutil.ClassifyError(cmdutil.NewUsageError("--title is required")); code != "validation_error" {
		t.Fatalf("usage error code = %q", code)
	}
	if code := cmdutil.ClassifyError(
		&daemonclient.RPCError{Code: rpc.CodeServerError, Message: "boom"},
	); code != "server_error" {
		t.Fatalf("server error code = %q", code)
	}
	if code := cmdutil.ClassifyError(
		&daemonclient.RPCError{Code: rpc.CodePathRestricted, Message: "path"},
	); code != "permission_denied" {
		t.Fatalf("restricted path code = %q", code)
	}
}

func TestRunTaskStart_SendsCreateRequestAndLinksWorkspace(t *testing.T) {
	t.Setenv("YISHAN_PROJECT_ID", "project-1")
	client := &cmdtest.FakeDaemon{Handle: func(method string, _ any, out any) error {
		switch method {
		case rpc.MethodLocalTaskCreate:
			task := out.(*localtask.Task)
			task.ID = "task-1"
			task.ProjectID = stringPointer("project-1")
			task.Status = localtask.StatusNew
		case rpc.MethodLocalTaskLinkWorkspace:
			link := out.(*localtask.WorkspaceLink)
			link.ID = "link-1"
			link.LocalTaskID = "task-1"
			link.WorkspaceID = "workspace-1"
		}
		return nil
	}}
	r := useFakeTaskDaemon(t, client)

	command := cmdtest.NewCommand("start", r.runTaskStart, registerTaskStartFlags)
	command.Flags().Set("title", "  Repair login  ")
	command.Flags().Set("goal", "Repair login")
	command.Flags().Set("priority", "high")
	command.Flags().Set("external-url", "https://linear.app/acme/issue/ENG-1")
	command.Flags().Set("workspace-id", "workspace-1")

	if err := r.runTaskStart(command, nil); err != nil {
		t.Fatalf("runTaskStart: %v", err)
	}
	methods := client.Methods()
	if len(methods) != 2 || methods[0] != rpc.MethodLocalTaskCreate || methods[1] != rpc.MethodLocalTaskLinkWorkspace {
		t.Fatalf("calls = %#v", methods)
	}
	create := client.Calls[0].Params.(localtask.CreateParams)
	if create.Title != "Repair login" || create.Description != "## Goal\n\nRepair login" ||
		create.ProjectID == nil || *create.ProjectID != "project-1" || create.Priority != localtask.PriorityHigh ||
		create.ExternalURL != "https://linear.app/acme/issue/ENG-1" {
		t.Fatalf("create params = %#v", create)
	}
	link := client.Calls[1].Params.(localtask.LinkWorkspaceParams)
	if link.TaskID != "task-1" || link.WorkspaceID != "workspace-1" {
		t.Fatalf("link params = %#v", link)
	}
}

func TestRunTaskStart_ReportsLinkFailureAfterCreation(t *testing.T) {
	t.Setenv("YISHAN_PROJECT_ID", "project-1")
	client := &cmdtest.FakeDaemon{Handle: func(method string, _ any, out any) error {
		if method == rpc.MethodLocalTaskCreate {
			out.(*localtask.Task).ID = "task-1"
			return nil
		}
		return errors.New("workspace not found")
	}}
	r := useFakeTaskDaemon(t, client)

	command := cmdtest.NewCommand("start", r.runTaskStart, registerTaskStartFlags)
	command.Flags().Set("title", "Repair login")
	command.Flags().Set("workspace-id", "workspace-9")
	err := r.runTaskStart(command, nil)
	if err == nil || !strings.Contains(err.Error(), "created but could not be linked") {
		t.Fatalf("link failure error = %v", err)
	}
}

func TestRunTaskRead_PrintsBriefAndDocuments(t *testing.T) {
	t.Setenv("YISHAN_PROJECT_ID", "project-1")
	client := &cmdtest.FakeDaemon{Handle: func(method string, _ any, out any) error {
		switch method {
		case rpc.MethodLocalTaskGet:
			task := out.(*localtask.Task)
			*task = scopedTestTask()
		case rpc.MethodLocalTaskReadDocument:
			request := out.(*localtask.DocumentResult)
			request.ID, request.Document, request.Content = "task-1", "plan", "# Plan\n"
		}
		return nil
	}}
	r := useFakeTaskDaemon(t, client)

	command := cmdtest.NewCommand("read", r.runTaskRead, registerTaskReadFlags)
	brief := cmdtest.CaptureStdout(t, func() {
		if err := r.runTaskRead(command, []string{"task-1"}); err != nil {
			t.Fatalf("runTaskRead brief: %v", err)
		}
	})
	if !strings.Contains(brief, "# Repair login") || !strings.Contains(brief, "**Status:** progressing") {
		t.Fatalf("brief = %q", brief)
	}

	command.Flags().Set("document", "plan")
	plan := cmdtest.CaptureStdout(t, func() {
		if err := r.runTaskRead(command, []string{"task-1"}); err != nil {
			t.Fatalf("runTaskRead plan: %v", err)
		}
	})
	if !strings.Contains(plan, "# Plan") {
		t.Fatalf("plan output = %q", plan)
	}
	readParams := client.Calls[len(client.Calls)-1].Params.(localtask.ReadDocumentParams)
	if readParams.ID != "task-1" || readParams.Document != "plan" {
		t.Fatalf("read params = %#v", readParams)
	}
}

func TestRunTaskRead_RejectsCrossScopeTaskAndUnknownID(t *testing.T) {
	t.Setenv("YISHAN_PROJECT_ID", "project-1")
	client := &cmdtest.FakeDaemon{Handle: func(method string, _ any, out any) error {
		switch method {
		case rpc.MethodLocalTaskGet:
			task := out.(*localtask.Task)
			*task = scopedTestTask()
			task.ProjectID = stringPointer("project-2")
		case rpc.MethodLocalTaskSearch:
			return nil
		}
		return nil
	}}
	r := useFakeTaskDaemon(t, client)

	command := cmdtest.NewCommand("read", r.runTaskRead, registerTaskReadFlags)
	if err := r.runTaskRead(
		command,
		[]string{"task-1"},
	); err == nil ||
		!strings.Contains(err.Error(), "does not belong") {
		t.Fatalf("cross scope error = %v", err)
	}

	client.Handle = func(method string, _ any, _ any) error {
		if method == rpc.MethodLocalTaskGet || method == rpc.MethodLocalTaskSearch {
			return &daemonclient.RPCError{Code: rpc.CodeNotFound, Message: "local task not found"}
		}
		return nil
	}
	err := r.runTaskRead(command, []string{"missing"})
	if !daemonclient.IsRPCCode(err, rpc.CodeNotFound) {
		t.Fatalf("unknown task error = %v", err)
	}
	if code := cmdutil.ClassifyError(err); code != "not_found" {
		t.Fatalf("classify = %q", code)
	}
}

func TestLoadScopedTask_FallsBackToStableKey(t *testing.T) {
	t.Setenv("YISHAN_PROJECT_ID", "project-1")
	client := &cmdtest.FakeDaemon{Handle: func(method string, _ any, out any) error {
		switch method {
		case rpc.MethodLocalTaskGet:
			return &daemonclient.RPCError{Code: rpc.CodeNotFound, Message: "local task not found"}
		case rpc.MethodLocalTaskSearch:
			keyed := scopedTestTask()
			keyed.TaskKey = stringPointer("YISHAN-12")
			results := out.(*[]localtask.SearchResult)
			*results = append(*results, localtask.SearchResult{Task: keyed})
		}
		return nil
	}}

	scope, err := resolveTaskScope("", false)
	if err != nil {
		t.Fatal(err)
	}
	task, err := loadScopedTask(taskclient.Client{Conn: client, Scope: scope}, "YISHAN-12")
	if err != nil || task.ID != "task-1" {
		t.Fatalf("loadScopedTask = %#v, %v", task, err)
	}
}

func TestRunTaskWrite_ResolvesContentSources(t *testing.T) {
	t.Setenv("YISHAN_PROJECT_ID", "project-1")
	client := &cmdtest.FakeDaemon{Handle: func(method string, _ any, out any) error {
		if method == rpc.MethodLocalTaskGet {
			*out.(*localtask.Task) = scopedTestTask()
		}
		return nil
	}}
	r := useFakeTaskDaemon(t, client)

	contentFile := t.TempDir() + "/plan.md"
	if err := os.WriteFile(contentFile, []byte("# Plan from file\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	command := cmdtest.NewCommand("write", r.runTaskWrite, registerTaskWriteFlags)
	command.Flags().Set("document", "plan")
	command.Flags().Set("file", contentFile)
	if err := r.runTaskWrite(command, []string{"task-1"}); err != nil {
		t.Fatalf("runTaskWrite file: %v", err)
	}
	writeParams := client.Calls[len(client.Calls)-1].Params.(localtask.WriteDocumentParams)
	if writeParams.Document != "plan" || writeParams.Content != "# Plan from file\n" {
		t.Fatalf("write params = %#v", writeParams)
	}

	command = cmdtest.NewCommand("append-note", r.runTaskAppendNote, registerTaskAppendNoteFlags)
	command.Flags().Set("file", "-")
	command.SetIn(strings.NewReader("note from stdin\n"))
	if err := r.runTaskAppendNote(command, []string{"task-1"}); err != nil {
		t.Fatalf("runTaskAppendNote stdin: %v", err)
	}
	appendParams := client.Calls[len(client.Calls)-1].Params.(localtask.AppendNoteParams)
	if appendParams.Content != "note from stdin\n" {
		t.Fatalf("append params = %#v", appendParams)
	}

	command = cmdtest.NewCommand("write", r.runTaskWrite, registerTaskWriteFlags)
	command.Flags().Set("document", "plan")
	command.Flags().Set("content", "inline")
	command.Flags().Set("file", "-")
	if err := r.runTaskWrite(command, []string{"task-1"}); err == nil {
		t.Fatal("expected content source conflict error")
	}
}

func TestRunTaskFinish_SendsOutcome(t *testing.T) {
	t.Setenv("YISHAN_PROJECT_ID", "project-1")
	client := &cmdtest.FakeDaemon{Handle: func(method string, _ any, out any) error {
		switch method {
		case rpc.MethodLocalTaskGet:
			*out.(*localtask.Task) = scopedTestTask()
		case rpc.MethodLocalTaskFinish:
			result := out.(*localtask.FinishResult)
			result.ID, result.Status = "task-1", localtask.StatusDone
		}
		return nil
	}}
	r := useFakeTaskDaemon(t, client)

	command := cmdtest.NewCommand("finish", r.runTaskFinish, registerTaskFinishFlags)
	command.Flags().Set("outcome", "Done; tests pass.")
	if err := r.runTaskFinish(command, []string{"task-1"}); err != nil {
		t.Fatalf("runTaskFinish: %v", err)
	}
	finishParams := client.Calls[len(client.Calls)-1].Params.(localtask.FinishParams)
	if finishParams.Outcome != "Done; tests pass." {
		t.Fatalf("finish params = %#v", finishParams)
	}
}

func scopedTestTask() localtask.Task {
	return localtask.Task{
		ID: "task-1", ProjectID: stringPointer("project-1"), Title: "Repair login",
		Description: "## Goal\n\nRepair login", Status: localtask.StatusProgressing,
		Priority: localtask.PriorityMedium, CreatedAt: "2026-11-12", UpdatedAt: "2026-11-12",
		Tags: []string{"cli"},
	}
}

func stringPointer(value string) *string { return &value }
