package taskclient

import (
	"fmt"

	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/rpc"
)

// Caller makes one daemon RPC call; daemonclient.Conn is one.
type Caller interface {
	Call(method string, params any, out any) error
}

// Client calls the daemon's Local Task methods within one scope.
type Client struct {
	Conn  Caller
	Scope Scope
}

func call[Out any](c Client, method string, params any) (Out, error) {
	var out Out
	err := c.Conn.Call(method, params, &out)
	return out, err
}

// Start creates a task and, when workspaceID is set, links it to that
// workspace.
func (c Client) Start(create localtask.CreateParams, workspaceID string) (localtask.Task, error) {
	task, err := call[localtask.Task](c, rpc.MethodLocalTaskCreate, create)
	if err != nil || workspaceID == "" {
		return task, err
	}
	if _, err := c.LinkWorkspace(task.ID, workspaceID); err != nil {
		return localtask.Task{}, fmt.Errorf(
			"task %s was created but could not be linked to workspace %s: %w", task.ID, workspaceID, err,
		)
	}
	return task, nil
}

// List returns the tasks of the scope that match request.
func (c Client) List(request ListRequest) ([]localtask.Task, error) {
	tasks, err := call[[]localtask.Task](c, rpc.MethodLocalTaskList, request)
	if err != nil {
		return nil, err
	}
	return c.Scope.Filter(tasks), nil
}

// Search returns the tasks of the scope that match request.
func (c Client) Search(request SearchRequest) ([]localtask.Task, error) {
	results, err := call[[]localtask.SearchResult](c, rpc.MethodLocalTaskSearch, request)
	if err != nil {
		return nil, err
	}
	tasks := make([]localtask.Task, 0, len(results))
	for _, result := range results {
		tasks = append(tasks, result.Task)
	}
	return c.Scope.Filter(tasks), nil
}

// Load resolves one task of the scope by opaque ID or stable key. A task of
// another scope is an *OutOfScopeError.
func (c Client) Load(identifier string) (localtask.Task, error) {
	task, err := call[localtask.Task](c, rpc.MethodLocalTaskGet, localtask.IDParams{ID: identifier})
	if err == nil {
		if !c.Scope.Contains(task) {
			return localtask.Task{}, &OutOfScopeError{TaskID: task.ID, Scope: c.Scope}
		}
		return task, nil
	}
	if !daemonclient.IsRPCCode(err, rpc.CodeNotFound) {
		return localtask.Task{}, err
	}
	keyed, keyErr := c.findByKey(identifier)
	if keyErr != nil {
		return localtask.Task{}, keyErr
	}
	if keyed != nil {
		return *keyed, nil
	}
	return localtask.Task{}, err
}

func (c Client) findByKey(key string) (*localtask.Task, error) {
	request := SearchRequest{ListRequest: ListRequest{ProjectID: c.Scope.ProjectID}, Query: key}
	results, err := call[[]localtask.SearchResult](c, rpc.MethodLocalTaskSearch, request)
	if err != nil {
		return nil, err
	}
	for index := range results {
		result := results[index]
		if result.TaskKey != nil && *result.TaskKey == key && c.Scope.Contains(result.Task) {
			return &results[index].Task, nil
		}
	}
	return nil, nil
}
