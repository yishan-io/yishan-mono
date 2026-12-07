package app

import (
	"context"
	"encoding/json"

	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
	"yishan/apps/cli/internal/preferences"
	"yishan/apps/cli/internal/terminal"
	workspacepr "yishan/apps/cli/internal/workspace/pr"
)

// The desktop app keeps workspace settings under this preference; automatic
// fixing is on unless it holds isAutoFixEnabled: false.
const (
	workspaceSettingsScope = "user"
	workspaceSettingsKey   = "workspace.settings"
)

// startPullRequestAutoFix lets the PR tracker hand failed checks of an agent's
// pull request to that agent: submitted to its Yishan agent session, else
// pasted into its terminal tab for the user to send.
func startPullRequestAutoFix(s state, in infra, st stores, native *nativeagentsvc.Service) {
	var prefs preferences.Store
	if st.Preferences != nil { // a nil store must not become a non-nil interface
		prefs = st.Preferences
	}
	s.PRTracker.SetAutoFix(workspacepr.AutoFixDeps{
		Deliver: func(ctx context.Context, fix workspacepr.AutoFix) (workspacepr.AutoFixOutcome, error) {
			return deliverAutoFix(ctx, native, in.Terminals, fix)
		},
		Enabled: func(ctx context.Context) bool { return autoFixEnabled(ctx, prefs) },
		OnAutoFix: func(event workspacepr.AutoFixEvent) {
			workspacepr.PublishAutoFix(in.Events, event)
		},
	})
}

func deliverAutoFix(
	ctx context.Context, native *nativeagentsvc.Service, terminals *terminal.Manager, fix workspacepr.AutoFix,
) (workspacepr.AutoFixOutcome, error) {
	var promptErr error
	if sessionID := fix.PullRequest.OriginSessionID; native != nil && sessionID != "" {
		// Queued after the turn the agent may be running.
		_, promptErr = native.Prompt(ctx, nativeagentsvc.AgentSessionPromptParams{
			SessionID: sessionID, Text: fix.Prompt, Delivery: "followUp",
		})
		if promptErr == nil {
			return workspacepr.AutoFixSubmitted, nil
		}
	}
	if terminals != nil {
		// Not submitted: the user may be typing in the terminal.
		pasted, err := terminals.PasteToTab(fix.Workspace.ID, fix.PullRequest.OriginTabID, fix.Prompt)
		if err != nil {
			return "", err
		}
		if pasted {
			return workspacepr.AutoFixPasted, nil
		}
	}
	return workspacepr.AutoFixNoAgent, promptErr
}

func autoFixEnabled(ctx context.Context, prefs preferences.Store) bool {
	if prefs == nil {
		return true
	}
	stored, err := prefs.Get(ctx, workspaceSettingsScope, workspaceSettingsKey)
	if err != nil || !stored.Found {
		return true
	}
	var settings struct {
		IsAutoFixEnabled *bool `json:"isAutoFixEnabled"`
	}
	if json.Unmarshal(stored.Value, &settings) != nil || settings.IsAutoFixEnabled == nil {
		return true
	}
	return *settings.IsAutoFixEnabled
}
