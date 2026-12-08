package workspace

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/workspace"
)

func (t tools) runCreate(
	ctx context.Context, raw json.RawMessage, update extension.AgentToolUpdateCallback,
) (extension.AgentToolResult, error) {
	in, err := decode[createInput](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	ref := t.resolve(refInput{ProjectID: in.ProjectID})
	if ref.ProjectID == "" {
		return extension.AgentToolResult{}, errors.New("missing project id; pass projectId")
	}
	if strings.TrimSpace(in.Branch) == "" {
		return extension.AgentToolResult{}, errors.New("branch is required")
	}
	sourceBranch := in.SourceBranch
	if sourceBranch == "" {
		sourceBranch = "main"
	}
	created, err := t.backend.Create(ctx, CreateRequest{
		ProjectID: ref.ProjectID, Branch: in.Branch, SourceBranch: sourceBranch,
		Name: in.Name, TaskRunPrompt: in.TaskRunPrompt, TaskRunModel: in.TaskRunModel,
		TaskRunAgent: in.TaskRunAgent, Progress: progressUpdates(update),
	})
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	return textResult(createdText(created), createdDetails(created)), nil
}

// progressUpdates reports each creation step to update as a partial result
// whose text is the step and its status; nil without update.
func progressUpdates(update extension.AgentToolUpdateCallback) func(workspace.CreateProgressEvent) {
	if update == nil {
		return nil
	}
	return func(event workspace.CreateProgressEvent) {
		line := fmt.Sprintf("%s: %s", event.StepID, event.Status)
		if event.Message != "" {
			line += " (" + event.Message + ")"
		}
		update(textResult(line, map[string]any{"workspaceId": event.WorkspaceID, "stepId": event.StepID}))
	}
}

// createdText is the result pi-workspace reports for a created workspace.
func createdText(created Created) string {
	var text strings.Builder
	fmt.Fprintf(&text, "Created workspace %s", created.WorkspaceID)
	if created.LocalPath != "" {
		fmt.Fprintf(&text, " at %s", created.LocalPath)
	}
	text.WriteString(".")
	if created.TaskRunStatus != "" {
		fmt.Fprintf(&text, " Task run: %s.", created.TaskRunStatus)
		if created.TaskRunSessionID != "" {
			fmt.Fprintf(&text, " Session: %s.", created.TaskRunSessionID)
		}
		if created.TaskRunTitle != "" {
			fmt.Fprintf(&text, " Title: %s.", created.TaskRunTitle)
		}
	}
	if created.TaskRunStatus == "failed" {
		text.WriteString(" Workspace creation succeeded, but the task run failed. Inspect workspace and run " +
			"state before retrying; do not recreate the workspace or automatically launch another run.")
	}
	return text.String()
}

func createdDetails(created Created) map[string]any {
	details := map[string]any{"workspaceId": created.WorkspaceID, "localPath": created.LocalPath}
	if created.TaskRunStatus != "" {
		details["taskRunStatus"] = created.TaskRunStatus
		details["taskRunSessionId"] = created.TaskRunSessionID
		details["taskRunTitle"] = created.TaskRunTitle
	}
	return details
}
