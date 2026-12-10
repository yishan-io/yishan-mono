// Package setup holds `yishan setup`, which installs agent integrations.
package setup

import (
	"strings"

	"github.com/rs/zerolog/log"
	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/output"
	setup "yishan/apps/cli/internal/agent/setup"
)

// NewCommand builds the `yishan setup` command group.
func NewCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "setup",
		Short: "Manage yishan integration with AI agents",
		Long: `Install yishan integrations such as agent hooks and shell wrappers for AI
coding agents.

Without a subcommand, runs all setup tasks (hook, Claude skills).`,
		Example: `  yishan setup
  yishan setup hook
  yishan setup state`,
		RunE: runSetupAll,
	}
	command.AddCommand(newHookCommand(), newSkillsCommand(), newStateCommand())
	return command
}

func newHookCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "hook",
		Short: "Install agent lifecycle hooks (notifications, prompts)",
		Long: `Install managed hook integrations for Claude, Gemini, OpenCode,
Codex, and Cursor agents. These hooks send lifecycle events
(Start, Stop, UserPromptSubmit, etc.) to the yishan daemon.`,
		Example: `  yishan setup hook
  yishan setup hook --remove`,
		RunE: func(cmd *cobra.Command, _ []string) error {
			remove, err := cmd.Flags().GetBool("remove")
			if err != nil {
				return err
			}
			if remove {
				if err := setup.RemoveManagedAgentRuntime(); err != nil {
					return err
				}
				return output.PrintAny(map[string]any{
					"action":  "removed",
					"message": "agent hooks removed from all supported agents",
				})
			}
			setup.EnsureManagedAgentRuntime()
			return output.PrintAny(map[string]any{
				"action":  "installed",
				"message": "agent hooks installed for all supported agents",
			})
		},
	}
	command.Flags().Bool("remove", false, "remove managed hook entries from all agents")
	return command
}

func newSkillsCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "skills",
		Short: "Install yishan skills for Claude Code",
		Long: `Copy the bundled yishan skills (task, memory, workspace) into ~/.claude/skills.
Only directories that yishan installed are replaced or removed; a skill
directory you created yourself with the same name is left untouched.`,
		Example: `  yishan setup skills
  yishan setup skills --remove`,
		Args: cobra.NoArgs,
		RunE: func(cmd *cobra.Command, _ []string) error {
			remove, err := cmd.Flags().GetBool("remove")
			if err != nil {
				return err
			}
			if remove {
				result, err := setup.RemoveClaudeSkills()
				if err != nil {
					return err
				}
				return output.PrintAny(map[string]any{"action": "removed", "skills": result})
			}
			result, err := setup.EnsureClaudeSkills()
			if err != nil {
				return err
			}
			return output.PrintAny(map[string]any{"action": "installed", "skills": result})
		},
	}
	command.Flags().Bool("remove", false, "remove yishan-managed skills from ~/.claude/skills")
	return command
}

func newStateCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "state",
		Short: "Show installed yishan integrations",
		Long:  `List all installed yishan integrations: hooks, MCP, assets, and shell wrappers.`,
		Example: `  yishan setup state
  yishan setup state --output json`,
		RunE: func(_ *cobra.Command, _ []string) error {
			state, err := setup.Installed()
			if err != nil {
				return err
			}
			return output.PrintRenderData(renderSetupState(state))
		},
	}
	return command
}

func runSetupAll(_ *cobra.Command, _ []string) error {
	var allErrors []string

	setup.EnsureManagedAgentRuntime()

	if _, err := setup.EnsureClaudeSkills(); err != nil {
		log.Warn().Err(err).Msg("setup: claude skill install failed")
		allErrors = append(allErrors, "claude skills: "+err.Error())
	}

	if len(allErrors) > 0 {
		return output.PrintAny(map[string]any{
			"action":  "partial",
			"message": "some setup tasks failed",
			"errors":  allErrors,
		})
	}

	return output.PrintAny(map[string]any{
		"action":  "installed",
		"message": "all setup tasks completed (hooks, claude skills)",
	})
}

func renderSetupState(state *setup.InstalledState) output.RenderData {
	rows := []map[string]any{
		{
			"resource":  "hooks",
			"installed": state.Hooks.Configured,
			"details":   formatHookDetails(state.Hooks),
		},
		{
			"resource":  "claude-skills",
			"installed": state.ClaudeSkills.Installed,
			"details":   strings.Join(state.ClaudeSkills.Skills, ", "),
		},
		{
			"resource":  "mcp",
			"installed": state.MCP.Configured,
			"details":   formatMCPDetails(state.MCP),
		},
	}

	return output.RenderData{
		Title:   "setup state",
		Columns: []string{"resource", "installed", "details"},
		Rows:    rows,
	}
}

func formatMCPDetails(m setup.MCPState) string {
	if !m.Configured {
		return ""
	}
	return strings.Join(m.Configs, ", ")
}

func formatHookDetails(h setup.HookState) string {
	if !h.Configured {
		return ""
	}
	return strings.Join(h.Agents, ", ")
}
