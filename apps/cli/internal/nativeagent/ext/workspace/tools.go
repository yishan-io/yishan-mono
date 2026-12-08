package workspace

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/workspace"
)

type tools struct {
	backend Backend
	scope   scope.Scope
}

// refInput names a workspace; empty ids are the session's own.
type refInput struct {
	ProjectID   string `json:"projectId"`
	WorkspaceID string `json:"workspaceId"`
}

type createInput struct {
	refInput
	Branch        string `json:"branch"`
	SourceBranch  string `json:"sourceBranch"`
	Name          string `json:"name"`
	TaskRunPrompt string `json:"taskRunPrompt"`
	TaskRunModel  string `json:"taskRunModel"`
	TaskRunAgent  string `json:"taskRunAgent"`
}

func (t tools) resolve(in refInput) refInput {
	if in.ProjectID == "" {
		in.ProjectID = t.scope.ProjectID
	}
	if in.WorkspaceID == "" {
		in.WorkspaceID = t.scope.WorkspaceID
	}
	return in
}

func (t tools) list(ctx context.Context, in refInput) ([]workspace.Record, error) {
	all, err := t.backend.List(ctx)
	if err != nil {
		return nil, err
	}
	listed := make([]workspace.Record, 0, len(all))
	for _, record := range all {
		if in.ProjectID == "" || record.ProjectID == in.ProjectID {
			listed = append(listed, record)
		}
	}
	return listed, nil
}

func (t tools) runList(
	ctx context.Context, raw json.RawMessage, _ extension.AgentToolUpdateCallback,
) (extension.AgentToolResult, error) {
	in, err := decode[refInput](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	listed, err := t.list(ctx, t.resolve(refInput{ProjectID: in.ProjectID}))
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	return jsonResult(map[string]any{"workspaces": listed}, map[string]any{"count": len(listed)})
}

func (t tools) runFind(
	ctx context.Context, raw json.RawMessage, _ extension.AgentToolUpdateCallback,
) (extension.AgentToolResult, error) {
	in, err := decode[refInput](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	in = t.resolve(in)
	if in.ProjectID == "" || in.WorkspaceID == "" {
		return extension.AgentToolResult{}, errors.New("missing project or workspace id")
	}
	listed, err := t.list(ctx, in)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	for _, record := range listed {
		if record.ID == in.WorkspaceID {
			body := map[string]any{"workspace": record, "projectId": in.ProjectID}
			return jsonResult(body, map[string]any{"workspaceId": record.ID, "localPath": record.LocalPath})
		}
	}
	return extension.AgentToolResult{}, fmt.Errorf("workspace %s was not found in project %s; "+
		"use workspace_list to find a valid id", in.WorkspaceID, in.ProjectID)
}

func (t tools) runClose(
	ctx context.Context, raw json.RawMessage, _ extension.AgentToolUpdateCallback,
) (extension.AgentToolResult, error) {
	in, err := decode[refInput](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	in = t.resolve(in)
	if in.WorkspaceID == "" {
		return extension.AgentToolResult{}, errors.New("missing workspace id")
	}
	closed, err := t.backend.Close(ctx, in.WorkspaceID)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	return jsonResult(map[string]any{"workspace": closed},
		map[string]any{"workspaceId": closed.ID, "status": closed.Status})
}

func decode[T any](raw json.RawMessage) (T, error) {
	var in T
	if err := json.Unmarshal(raw, &in); err != nil {
		return in, fmt.Errorf("decode params: %w", err)
	}
	return in, nil
}

func jsonResult(body any, details map[string]any) (extension.AgentToolResult, error) {
	encoded, err := json.MarshalIndent(body, "", "  ")
	if err != nil {
		return extension.AgentToolResult{}, fmt.Errorf("encode result: %w", err)
	}
	return textResult(string(encoded), details), nil
}

func textResult(text string, details map[string]any) extension.AgentToolResult {
	return extension.AgentToolResult{
		Content: []ai.ToolResultMessageContent{ai.TextContent{Text: text}},
		Details: details,
	}
}
