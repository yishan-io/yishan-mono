package cmd

import "testing"

func TestBuildMCPWorkspaceTaskRunArgs_UsesPromptWithoutExplicitAgentKind(t *testing.T) {
	taskRun := buildMCPWorkspaceTaskRunArgs(workspaceCreateArgs{
		TaskRunPrompt: "Implement the task",
	})

	if taskRun["prompt"] != "Implement the task" {
		t.Fatalf("prompt = %q, want task prompt", taskRun["prompt"])
	}
	if _, exists := taskRun["agentKind"]; exists {
		t.Fatalf("agentKind = %q, want omitted so the daemon defaults to the Yishan agent", taskRun["agentKind"])
	}
}

func TestBuildMCPWorkspaceTaskRunArgs_OmitsTaskRunWithoutPrompt(t *testing.T) {
	taskRun := buildMCPWorkspaceTaskRunArgs(workspaceCreateArgs{})
	if taskRun != nil {
		t.Fatalf("taskRun = %#v, want nil", taskRun)
	}
}

func TestBuildMCPWorkspaceTaskRunArgs_PassesAgentKind(t *testing.T) {
	taskRun := buildMCPWorkspaceTaskRunArgs(workspaceCreateArgs{
		TaskRunPrompt: "Implement the task",
		TaskRunAgent:  "claude",
	})
	if taskRun["agentKind"] != "claude" {
		t.Fatalf("agentKind = %v, want claude", taskRun["agentKind"])
	}
}
