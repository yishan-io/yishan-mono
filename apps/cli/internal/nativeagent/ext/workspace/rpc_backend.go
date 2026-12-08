package workspace

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

// Caller makes one daemon RPC call; *daemonclient.PersistentClient is one.
type Caller interface {
	CallContext(ctx context.Context, method string, params any, out any) error
}

// EventConn is a daemon connection that also receives the events the daemon
// pushes; *daemonclient.PersistentClient is one.
type EventConn interface {
	Caller
	SetNotificationHandler(handler func(method string, params json.RawMessage))
	Close() error
}

// RPCBackend is the workspace service of a daemon, reached over RPC. Create
// dials a connection of its own to watch the create's events, so concurrent
// creates do not share one notification handler.
type RPCBackend struct {
	Caller Caller
	Dial   func(ctx context.Context) (EventConn, error)
}

var _ Backend = RPCBackend{}

// List returns the workspaces of every local project.
func (b RPCBackend) List(ctx context.Context) ([]workspace.Record, error) {
	var projects []struct {
		Workspaces []workspace.Record `json:"workspaces"`
	}
	if err := b.Caller.CallContext(ctx, rpc.MethodProjectListWithWkspaces, nil, &projects); err != nil {
		return nil, err
	}
	var records []workspace.Record
	for _, project := range projects {
		records = append(records, project.Workspaces...)
	}
	return records, nil
}

// Close closes a workspace as the Yishan agent does: without forcing, and
// keeping its branch.
func (b RPCBackend) Close(ctx context.Context, workspaceID string) (Closed, error) {
	var result rpc.WorkspaceCloseResult
	command := workspace.CloseCommand{WorkspaceID: workspaceID}
	if err := b.Caller.CallContext(ctx, rpc.MethodWorkspaceClose, command, &result); err != nil {
		return Closed{}, err
	}
	return Closed{ID: result.Workspace.ID, Status: result.Workspace.Status}, nil
}

// Create creates the workspace and waits for its creation to complete,
// reporting each step to req.Progress.
func (b RPCBackend) Create(ctx context.Context, req CreateRequest) (Created, error) {
	if b.Dial == nil {
		return Created{}, errors.New("workspace_create cannot watch the daemon's events")
	}
	conn, err := b.Dial(ctx)
	if err != nil {
		return Created{}, fmt.Errorf("connect to the daemon: %w", err)
	}
	defer func() { _ = conn.Close() }()
	watch := newCreateWatch(req.Progress)
	conn.SetNotificationHandler(watch.handle)
	defer conn.SetNotificationHandler(nil)
	if err := conn.CallContext(ctx, rpc.MethodFrontendEventsStream, nil, nil); err != nil {
		return Created{}, fmt.Errorf("subscribe to the daemon's events: %w", err)
	}
	var accepted struct {
		ID string `json:"id"`
	}
	if err := conn.CallContext(ctx, rpc.MethodWorkspaceCreate, createCommand(req), &accepted); err != nil {
		return Created{}, err
	}
	if accepted.ID == "" {
		return Created{}, errors.New("the daemon did not return a workspace id")
	}
	ctx, cancel := context.WithTimeout(ctx, CreateTimeout)
	defer cancel()
	return watch.wait(ctx, conn, accepted.ID)
}

func createCommand(req CreateRequest) workspace.CreateCommand {
	command := workspace.CreateCommand{
		ProjectID: req.ProjectID, WorkspaceName: req.Name,
		Branch: req.Branch, SourceBranch: req.SourceBranch,
	}
	if req.TaskRunPrompt != "" {
		command.TaskRun = &workspace.TaskRunConfig{
			AgentKind: req.TaskRunAgent, Prompt: req.TaskRunPrompt, Model: req.TaskRunModel,
		}
	}
	return command
}
