package service

import (
	"yishan/apps/cli/internal/workspace"
	application "yishan/apps/cli/internal/workspace/application"
)

type workspaceCreateParams = workspace.CreateCommand

// preparedWorkspaceCreate and friends are the daemon's aliases for the
// application package types so the transport layer speaks the domain
// vocabulary.
type preparedWorkspaceCreate = application.CreatePlan

type workspaceCloseParams = workspace.CloseCommand

type workspaceCreateStartedEvent = application.StartedEvent
