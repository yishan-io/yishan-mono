package automation

import (
	"context"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/output"
	automationsvc "yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/rpc"
)

func (r *runner) newStatusCommand(use, status, short string) *cobra.Command {
	return &cobra.Command{
		Use:   use + " <id>",
		Short: short,
		Args:  cobra.ExactArgs(1),
		RunE: func(_ *cobra.Command, args []string) error {
			return r.withBackend(func(ctx context.Context, backend backend) error {
				updated, err := backend.SetStatus(ctx, rpc.AutomationSetStatusParams{
					AutomationID: args[0], Status: status,
				})
				if err != nil {
					return err
				}
				return output.PrintAny(updated)
			})
		},
	}
}

func (r *runner) newDeleteCommand() *cobra.Command {
	return &cobra.Command{
		Use:   "delete <id>",
		Short: "Delete an automation and its runs",
		Args:  cobra.ExactArgs(1),
		RunE: func(_ *cobra.Command, args []string) error {
			return r.withBackend(func(ctx context.Context, backend backend) error {
				result, err := backend.Delete(ctx, rpc.AutomationRefParams{AutomationID: args[0]})
				if err != nil {
					return err
				}
				return output.PrintAny(result)
			})
		},
	}
}

func (r *runner) newRunCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "run <id>",
		Short: "Run an automation once now, or test it by replaying an event",
		Long: `Start one run of an automation in the background. With --event, replay that
event (the event id of an earlier run, from "yishan automation runs") as a test.`,
		Example: `  yishan automation run <id>
  yishan automation run <id> --event <event-id>`,
		Args: cobra.ExactArgs(1),
		RunE: r.runRun,
	}
	command.Flags().String("event", "", "event id to replay as a test")
	return command
}

func (r *runner) runRun(command *cobra.Command, args []string) error {
	eventID, err := command.Flags().GetString("event")
	if err != nil {
		return err
	}
	return r.withBackend(func(ctx context.Context, backend backend) error {
		var started any
		if eventID != "" {
			started, err = backend.Test(ctx, rpc.AutomationTestParams{AutomationID: args[0], EventID: eventID})
		} else {
			started, err = backend.RunNow(ctx, rpc.AutomationRefParams{AutomationID: args[0]})
		}
		if err != nil {
			return err
		}
		return output.PrintAny(started)
	})
}

func (r *runner) newRunsCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "runs <id>",
		Short: "List an automation's recent runs, newest first",
		Args:  cobra.ExactArgs(1),
		RunE: func(command *cobra.Command, args []string) error {
			limit, err := command.Flags().GetInt("limit")
			if err != nil {
				return err
			}
			return r.withBackend(func(ctx context.Context, backend backend) error {
				runs, err := backend.ListRuns(ctx, rpc.AutomationListRunsParams{AutomationID: args[0], Limit: limit})
				if err != nil {
					return err
				}
				if output.IsJSON() {
					return output.PrintAny(runs)
				}
				return output.PrintRenderData(runRows(runs))
			})
		},
	}
	command.Flags().Int("limit", 20, "how many runs to list (at most 100)")
	return command
}

// runRows is the table of runs: when, what started it, how it ended.
func runRows(runs []automationsvc.Run) output.RenderData {
	rows := make([]map[string]any, 0, len(runs))
	for _, run := range runs {
		row := map[string]any{
			"id": run.ID, "status": run.Status, "event": run.Event.Source, "eventId": run.Event.ID,
			"occurredAt": run.Event.OccurredAt,
		}
		switch {
		case run.SkipReason != nil:
			row["detail"] = "skipped: " + *run.SkipReason
		case run.ErrorMessage != nil:
			row["detail"] = *run.ErrorMessage
		}
		rows = append(rows, row)
	}
	return output.RenderData{Rows: rows, Columns: []string{"id", "status", "event", "occurredAt", "eventId", "detail"}}
}
