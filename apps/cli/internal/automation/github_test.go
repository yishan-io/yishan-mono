package automation_test

import (
	"context"
	"reflect"
	"strings"
	"testing"

	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/rpc"
)

func gitHubParams(eventType string, filters *rpc.AutomationTriggerFilters) rpc.AutomationCreateParams {
	return rpc.AutomationCreateParams{
		ProjectID: "project-1", Name: "On PR", Action: delegateAction(),
		Trigger: rpc.AutomationTriggerInput{Source: "github", Type: eventType, Filters: filters},
	}
}

func TestGitHubTrigger_KeepsItsTypeAndFilters(t *testing.T) {
	h := newHarness(t)
	h.gitHubRepo = "acme/app"
	filters := rpc.AutomationTriggerFilters{Repos: []string{"Acme/App"}, Labels: []string{" bug ", "bug"}}
	job, err := h.svc.Create(context.Background(), gitHubParams("github.pr.opened", &filters))
	if err != nil || job.Trigger.Type != "github.pr.opened" || job.NextFireAt != nil ||
		!reflect.DeepEqual(job.Trigger.Filters.Labels, []string{"bug"}) {
		t.Fatalf("created = %+v, %v", job, err)
	}
	updated, err := h.svc.Update(context.Background(), rpc.AutomationUpdateParams{
		AutomationID: job.ID, Trigger: &rpc.AutomationTriggerPatch{
			Filters: &rpc.AutomationTriggerFilters{Senders: []string{"octo"}},
		},
	})
	if err != nil || updated.Trigger.Type != "github.pr.opened" || len(updated.Trigger.Filters.Labels) != 0 ||
		!reflect.DeepEqual(updated.Trigger.Filters.Senders, []string{"octo"}) {
		t.Fatalf("updated = %+v, %v", updated, err)
	}
}

func TestGitHubTrigger_CreateRefusesWhatCanNeverRun(t *testing.T) {
	agentRun := gitHubParams("github.pr.opened", nil)
	agentRun.Action = rpc.AutomationActionInput{Kind: "agent_run", AgentRun: &rpc.AutomationAgentRun{Prompt: "p"}}
	for want, params := range map[string]rpc.AutomationCreateParams{
		"agent_run":    agentRun,
		"trigger.type": gitHubParams("github.pr.closed", nil),
		"hookIds": gitHubParams("github.pr.opened",
			&rpc.AutomationTriggerFilters{HookIDs: []string{"hook-1"}}),
		"no labels to filter": gitHubParams("github.ci.failed", &rpc.AutomationTriggerFilters{Labels: []string{"bug"}}),
		"by branch": gitHubParams("github.pr.opened",
			&rpc.AutomationTriggerFilters{Branches: []string{"main"}}),
		"the project's repository, acme/app": gitHubParams("github.pr.opened",
			&rpc.AutomationTriggerFilters{Repos: []string{"acme/other"}}),
	} {
		h := newHarness(t)
		h.gitHubRepo = "acme/app"
		_, err := h.svc.Create(context.Background(), params)
		if err == nil || rpc.MapError(err).Code != rpc.CodeInvalidParams || !strings.Contains(err.Error(), want) {
			t.Errorf("err = %v, want invalid params about %q", err, want)
		}
	}
	h := newHarness(t) // its project is not on GitHub
	if _, err := h.svc.Create(context.Background(), gitHubParams("github.pr.opened", nil)); err == nil {
		t.Error("a project without a GitHub repository was accepted")
	}
}

func TestGitHubTrigger_OffersOnlyEventsOfItsRepository(t *testing.T) {
	h := newHarness(t)
	h.gitHubRepo = "acme/app"
	job, err := h.svc.Create(context.Background(), gitHubParams("github.pr.opened", nil))
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	for _, repo := range []string{"Acme/App", "acme/other"} {
		if _, err := h.hub.Ingest(context.Background(), eventhub.Event{
			Source: "github", Type: "github.pr.opened", Subject: repo, DedupeKey: repo, ProjectIDs: []string{"none"},
			Payload: []byte(`{"repo":"` + repo + `","title":"Fix"}`),
		}); err != nil {
			t.Fatalf("ingest: %v", err)
		}
	}
	events, err := h.svc.RecentEvents(context.Background(), rpc.AutomationListRunsParams{AutomationID: job.ID})
	if err != nil || len(events) != 1 || events[0].Subject != "Acme/App" {
		t.Fatalf("recent events = %+v, %v; want those of acme/app", events, err)
	}
}

func TestTriggerTypes_ListEachGitHubEventOnce(t *testing.T) {
	h := newHarness(t)
	types, err := h.svc.TriggerTypes(context.Background(), rpc.AutomationTriggerTypesParams{})
	if err != nil {
		t.Fatalf("trigger types: %v", err)
	}
	seen := map[string]bool{}
	for _, triggerType := range types {
		names := map[string]bool{}
		for _, variable := range triggerType.Variables {
			if names[variable.Name] {
				t.Errorf("%s lists %s twice", triggerType.Type, variable.Name)
			}
			names[variable.Name] = true
		}
		if triggerType.Source == "github" {
			seen[triggerType.Type] = names["event.repo"] && names["event.url"]
		}
	}
	for _, want := range []string{
		"github.pr.opened", "github.pr.merged", "github.pr.review_submitted", "github.pr.review_comment",
		"github.comment.created", "github.issue.opened", "github.issue.labeled", "github.ci.failed",
	} {
		if !seen[want] {
			t.Errorf("%s is missing or has no repo and url", want)
		}
	}
}
