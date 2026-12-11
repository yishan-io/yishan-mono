package automation

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/cmdtest"
	"yishan/apps/cli/cmd/cmdutil"
	automationsvc "yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/rpc"
)

func fakeRunner(daemon *cmdtest.FakeDaemon) *runner {
	return &runner{connect: func(context.Context) (daemonclient.Conn, error) { return daemon, nil }}
}

// answer encodes result into the call's out value.
func answer(result any) func(string, any, any) error {
	return func(_ string, _ any, out any) error {
		raw, _ := json.Marshal(result)
		return json.Unmarshal(raw, out)
	}
}

func TestCreate_SendsAScheduleTriggerAndAnAgentRun(t *testing.T) {
	t.Setenv("YISHAN_PROJECT_ID", "p-env")
	daemon := &cmdtest.FakeDaemon{Handle: answer(automationsvc.Automation{ID: "a1"})}
	r := fakeRunner(daemon)
	command := cmdtest.NewCommand("create", r.runCreate, func(c *cobra.Command) {
		c.Flags().String("project-id", "", "")
		registerFieldFlags(c)
	})
	command.SetArgs([]string{"--name", "Deps", "--cron", "0 9 * * 1", "--prompt", "Check", "--timezone", "UTC",
		"--model", "m", "--timeout", "60"})
	cmdtest.CaptureStdout(t, func() {
		if err := command.Execute(); err != nil {
			t.Fatal(err)
		}
	})
	created := daemon.Calls[0].Params.(rpc.AutomationCreateParams)
	if daemon.Calls[0].Method != rpc.MethodAutomationCreate || created.ProjectID != "p-env" ||
		created.Trigger.Source != "schedule" || created.Trigger.Schedule.CronExpression != "0 9 * * 1" ||
		created.Action.Kind != "agent_run" || created.Action.AgentRun.Prompt != "Check" ||
		*created.Action.AgentRun.Model != "m" || created.Action.AgentRun.TimeoutSeconds != 60 {
		t.Fatalf("created = %+v", created)
	}
}

func TestCreate_RequiresNameCronAndPrompt(t *testing.T) {
	t.Setenv("YISHAN_PROJECT_ID", "p")
	if _, err := createParams(map[string]string{"name": "x", "cron": "* * * * *"}, 0); err == nil ||
		!strings.Contains(err.Error(), "--prompt") {
		t.Fatalf("err = %v", err)
	}
}

func TestUpdate_SendsOnlyTheFlagsGiven(t *testing.T) {
	daemon := &cmdtest.FakeDaemon{Handle: answer(automationsvc.Automation{ID: "a1"})}
	r := fakeRunner(daemon)
	command := cmdtest.NewCommand("update", r.runUpdate, registerFieldFlags)
	command.SetArgs([]string{"a1", "--cron", "0 8 * * *", "--model", ""})
	cmdtest.CaptureStdout(t, func() {
		if err := command.Execute(); err != nil {
			t.Fatal(err)
		}
	})
	updated := daemon.Calls[0].Params.(rpc.AutomationUpdateParams)
	schedule, agent := updated.Trigger.Schedule, updated.Action.AgentRun
	if updated.AutomationID != "a1" || updated.Name != nil || *schedule.CronExpression != "0 8 * * *" ||
		schedule.Timezone != nil || agent.Prompt != nil || !agent.Model.Set || *agent.Model.Value != "" ||
		agent.TimeoutSeconds != nil {
		t.Fatalf("updated = %+v", updated)
	}
	renamed := cmdtest.NewCommand("update", r.runUpdate, registerFieldFlags)
	renamed.SetArgs([]string{"a1", "--name", "Other"})
	cmdtest.CaptureStdout(t, func() {
		if err := renamed.Execute(); err != nil {
			t.Fatal(err)
		}
	})
	if updated = daemon.Calls[1].Params.(rpc.AutomationUpdateParams); updated.Trigger != nil || updated.Action != nil {
		t.Fatalf("rename = %+v, want no trigger or action settings", updated)
	}
	empty := cmdtest.NewCommand("update", r.runUpdate, registerFieldFlags)
	empty.SetArgs([]string{"a1"})
	if err := empty.Execute(); err == nil {
		t.Fatal("expected an update without flags to be refused")
	}
}

func TestRun_ReplaysAnEventWhenGivenOne(t *testing.T) {
	daemon := &cmdtest.FakeDaemon{Handle: answer(automationsvc.RunNowResult{OK: true})}
	r := fakeRunner(daemon)
	for _, args := range [][]string{{"a1"}, {"a1", "--event", "e1"}} {
		command := r.newRunCommand()
		command.SetArgs(args)
		cmdtest.CaptureStdout(t, func() {
			if err := command.Execute(); err != nil {
				t.Fatal(err)
			}
		})
	}
	want := []string{rpc.MethodAutomationRunNow, rpc.MethodAutomationTest}
	if got := daemon.Methods(); !slices.Equal(got, want) {
		t.Fatalf("methods = %v, want %v", got, want)
	}
}

func TestListRows_SummarizesTheTrigger(t *testing.T) {
	next := "2026-12-12T09:00:00.000Z"
	rows := listRows([]automationsvc.Automation{{
		ID: "a1", Name: "Deps", Status: "active", NextFireAt: &next,
		Trigger: automationsvc.Trigger{Source: "schedule", Schedule: &automationsvc.Schedule{
			CronExpression: "0 9 * * *", Timezone: "UTC",
		}},
	}, {
		ID: "a2", Trigger: automationsvc.Trigger{
			Source: "webhook", Filters: &rpc.AutomationTriggerFilters{HookIDs: []string{"h1", "h2"}},
		},
	}}).Rows
	if rows[0]["trigger"] != "0 9 * * * (UTC)" || rows[0]["nextFireAt"] != next || rows[1]["trigger"] != "webhook (2)" {
		t.Fatalf("rows = %+v", rows)
	}
}

func TestWriteCommands_RefuseInsideAnAutomationRun(t *testing.T) {
	t.Setenv("YISHAN_AUTOMATION_RUN", "1")
	command := NewCommand(&cmdutil.Deps{})
	for _, name := range []string{"create", "update", "pause", "resume", "delete", "run"} {
		sub, _, err := command.Find([]string{name})
		if err != nil || sub.PreRunE == nil {
			t.Fatalf("%s: no guard (%v)", name, err)
		}
		if err := sub.PreRunE(sub, nil); !errors.Is(err, errInAutomationRun) {
			t.Fatalf("%s: err = %v, want errInAutomationRun", name, err)
		}
	}
	for _, name := range []string{"list", "show", "runs"} {
		if sub, _, _ := command.Find([]string{name}); sub.PreRunE != nil {
			t.Fatalf("%s reads only and must not be guarded", name)
		}
	}
}

func TestWriteCommands_RunOutsideAnAutomationRun(t *testing.T) {
	t.Setenv("YISHAN_AUTOMATION_RUN", "")
	sub, _, _ := NewCommand(&cmdutil.Deps{}).Find([]string{"delete"})
	if err := sub.PreRunE(sub, nil); err != nil {
		t.Fatalf("err = %v", err)
	}
}
