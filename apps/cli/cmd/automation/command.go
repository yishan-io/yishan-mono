// Package automation holds the `yishan automation` commands: list, show,
// create, change, run and delete the automations of the local event hub,
// and read their runs.
package automation

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/output"
	automationsvc "yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/nativeagent/mcptools"
	"yishan/apps/cli/internal/rpc"
)

// errInAutomationRun refuses a change from an automation's own run, so an
// automation cannot create, change or start automations; reading is allowed.
var errInAutomationRun = errors.New("an automation's run cannot create, change, delete or run automations")

// refuseInAutomationRun stops a command that changes automations when it
// runs inside an automation's run (YISHAN_AUTOMATION_RUN is set).
func refuseInAutomationRun(*cobra.Command, []string) error {
	if !mcptools.OffersAutomations() {
		return errInAutomationRun
	}
	return nil
}

// runner runs the automation commands against the daemon.
type runner struct {
	// connect opens the daemon connection; tests replace it with a fake.
	connect func(ctx context.Context) (daemonclient.Conn, error)
}

// NewCommand builds the `yishan automation` command group.
func NewCommand(deps *cmdutil.Deps) *cobra.Command {
	r := &runner{connect: deps.ConnectStreaming}
	command := &cobra.Command{
		Use:     "automation",
		Aliases: []string{"automations"},
		Short:   "Manage automations (what runs on a schedule or an event)",
	}
	writes := []*cobra.Command{
		r.newCreateCommand(), r.newUpdateCommand(),
		r.newStatusCommand("pause", automationsvc.StatusPaused, "Stop an automation from running on its own"),
		r.newStatusCommand("resume", automationsvc.StatusActive, "Let a paused automation run on its own again"),
		r.newDeleteCommand(), r.newRunCommand(),
	}
	for _, write := range writes {
		write.PreRunE = refuseInAutomationRun
	}
	command.AddCommand(r.newListCommand(), r.newShowCommand(), r.newRunsCommand())
	command.AddCommand(writes...)
	return command
}

// withBackend runs one command body against the daemon's automation
// service.
func (r *runner) withBackend(run func(ctx context.Context, backend backend) error) error {
	ctx := context.Background()
	conn, err := r.connect(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()
	return run(ctx, backend{conn: conn})
}

func (r *runner) newListCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "list",
		Short: "List automations",
		Long:  `List automations of --project-id, else of YISHAN_PROJECT_ID, else of every project.`,
		Example: `  yishan automation list
  yishan automation list --project-id <id> --output json`,
		Args: cobra.NoArgs,
		RunE: r.runList,
	}
	command.Flags().String("project-id", "", "project ID (defaults to YISHAN_PROJECT_ID)")
	return command
}

func (r *runner) runList(command *cobra.Command, _ []string) error {
	projectID, err := cmdutil.FlagString(command, "project-id")
	if err != nil {
		return err
	}
	if projectID == "" {
		projectID = strings.TrimSpace(os.Getenv(cmdutil.ProjectIDEnvKey))
	}
	return r.withBackend(func(ctx context.Context, backend backend) error {
		automations, err := backend.List(ctx, rpc.AutomationListParams{ProjectID: projectID})
		if err != nil {
			return err
		}
		if output.IsJSON() {
			return output.PrintAny(automations)
		}
		return output.PrintRenderData(listRows(automations))
	})
}

// listRows is the table of automations: one summary line each.
func listRows(automations []automationsvc.Automation) output.RenderData {
	rows := make([]map[string]any, 0, len(automations))
	for _, item := range automations {
		row := map[string]any{"id": item.ID, "name": item.Name, "status": item.Status, "trigger": item.Trigger.Source}
		if schedule := item.Trigger.Schedule; schedule != nil {
			row["trigger"] = schedule.CronExpression + " (" + schedule.Timezone + ")"
		}
		if filters := item.Trigger.Filters; filters != nil && item.Trigger.Source == automationsvc.TriggerWebhook {
			row["trigger"] = fmt.Sprintf("%s (%d)", item.Trigger.Source, len(filters.HookIDs))
		}
		if item.Trigger.Source == automationsvc.TriggerGitHub {
			row["trigger"] = item.Trigger.Type
		}
		if item.NextFireAt != nil {
			row["nextFireAt"] = *item.NextFireAt
		}
		if item.LastRun != nil {
			row["lastRun"] = item.LastRun.Status
		}
		rows = append(rows, row)
	}
	return output.RenderData{Rows: rows, Columns: []string{"id", "name", "status", "trigger", "nextFireAt", "lastRun"}}
}

func (r *runner) newShowCommand() *cobra.Command {
	return &cobra.Command{
		Use:   "show <id>",
		Short: "Show one automation",
		Args:  cobra.ExactArgs(1),
		RunE: func(_ *cobra.Command, args []string) error {
			return r.withBackend(func(ctx context.Context, backend backend) error {
				found, err := backend.Get(ctx, rpc.AutomationRefParams{AutomationID: args[0]})
				if err != nil {
					return err
				}
				return output.PrintAny(found)
			})
		},
	}
}
