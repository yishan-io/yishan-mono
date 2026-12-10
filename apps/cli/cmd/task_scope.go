package cmd

import (
	"context"
	"errors"
	"os"
	"strings"

	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/daemonctl"
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/localtask/taskclient"
)

// newTaskDaemonClient connects to the daemon; tests replace it with a fake.
var newTaskDaemonClient = func(ctx context.Context) (daemonclient.Conn, error) {
	wsURL, err := daemonctl.FindForStreaming()
	if err != nil {
		return nil, err
	}
	return daemonclient.Connect(ctx, newPersistentDaemonRPCClient, wsURL)
}

// resolveTaskScope reads the explicit project scope of a command:
// --project-id wins, then YISHAN_PROJECT_ID. --global selects the global scope
// and conflicts with an explicit --project-id. Missing scope is an error so a
// project-scoped write can never silently become a global write.
func resolveTaskScope(projectFlag string, globalFlag bool) (taskclient.Scope, error) {
	explicitProjectID := projectFlag
	if globalFlag && explicitProjectID != "" {
		return taskclient.Scope{}, newUsageError("--global and --project-id cannot be combined")
	}
	if globalFlag {
		return taskclient.Scope{}, nil
	}
	projectID := explicitProjectID
	if projectID == "" {
		projectID = strings.TrimSpace(os.Getenv(projectIDEnvKey))
	}
	if projectID == "" {
		return taskclient.Scope{}, newUsageError(
			"no project scope: pass --project-id <id>, set YISHAN_PROJECT_ID, or pass --global",
		)
	}
	return taskclient.Scope{ProjectID: &projectID}, nil
}

// withTaskDaemon runs one command body against a connected daemon client.
func withTaskDaemon(scope taskclient.Scope, run func(client taskclient.Client) error) error {
	conn, err := newTaskDaemonClient(context.Background())
	if err != nil {
		return err
	}
	defer conn.Close()
	return run(taskclient.Client{Conn: conn, Scope: scope})
}

// loadScopedTask resolves one task by opaque ID or stable key and rejects
// tasks outside the command's explicit scope as a usage error.
func loadScopedTask(client taskclient.Client, identifier string) (localtask.Task, error) {
	taskIdentifier := strings.TrimSpace(identifier)
	if taskIdentifier == "" {
		return localtask.Task{}, newUsageError("task id must not be empty")
	}
	task, err := client.Load(taskIdentifier)
	var outOfScope *taskclient.OutOfScopeError
	if errors.As(err, &outOfScope) {
		return localtask.Task{}, newUsageError("%s", outOfScope.Error())
	}
	return task, err
}
