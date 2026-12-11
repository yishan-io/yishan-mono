package claudestream

import (
	"context"
	"encoding/json"
	"slices"
	"testing"
	"time"
)

func names[T any](items []T, name func(T) string) []string {
	out := make([]string, 0, len(items))
	for _, item := range items {
		out = append(out, name(item))
	}
	return out
}

func commandNames(commands []Command) []string {
	return names(commands, func(c Command) string { return c.Name })
}

func agentNames(agents []Agent) []string {
	return names(agents, func(a Agent) string { return a.Name })
}

func TestSession_keepsTheCommandsAndAgentsTheCLIOffers(t *testing.T) {
	session, _, _ := openFake(t, fakeSetup{fixture: "plain_turn"})
	// plain_turn lists clear, compact, context, init, model and usage.
	if got := commandNames(session.Commands()); !slices.Equal(got, []string{"compact", "context", "init", "usage"}) {
		t.Fatalf("commands = %v", got)
	}
	compact := session.Commands()[0]
	if compact.ArgumentHint == "" || !compact.Builtin || compact.Description == "" {
		t.Fatalf("compact = %+v", compact)
	}
	if got := agentNames(session.Agents()); !slices.Equal(got, []string{"Explore", "general-purpose"}) {
		t.Fatalf("agents = %v", got)
	}
}

func TestSession_refreshesTheListsWhenTheProcessRestarts(t *testing.T) {
	session, rec, _ := openFake(t, fakeSetup{fixture: "plain_turn"})
	session.mu.Lock()
	first := session.proc
	session.commands, session.agents = nil, nil
	session.opts.IdleTimeout = 10 * time.Millisecond
	session.startIdleLocked()
	session.mu.Unlock()
	<-first.done
	if _, err := session.Prompt(context.Background(), "hi", nil); err != nil {
		t.Fatalf("prompt after reap: %v", err)
	}
	rec.waitSettled(t, 1)
	if len(session.Commands()) == 0 || len(session.Agents()) == 0 {
		t.Fatalf("lists after restart: %v %v", session.Commands(), session.Agents())
	}
}

func TestInitReply_hidesBuiltinsThatDoNotWorkInAHost(t *testing.T) {
	var reply initReply
	raw := `{"commands":[
		{"name":"clear","builtin":true},{"name":"model","builtin":true},{"name":"__remote-workflow","builtin":true},
		{"name":"context","builtin":true},{"name":"model"},{"name":"shout","description":"Shout (project)"}
	],"agents":[{"name":"pirate","description":"Talks like a pirate"},{"name":""}]}`
	if err := json.Unmarshal([]byte(raw), &reply); err != nil {
		t.Fatal(err)
	}
	// A user's own "model" command is not the built-in, so it stays.
	if got := commandNames(reply.commands()); !slices.Equal(got, []string{"context", "model", "shout"}) {
		t.Fatalf("commands = %v", got)
	}
	if got := agentNames(reply.agents()); !slices.Equal(got, []string{"pirate"}) {
		t.Fatalf("agents = %v", got)
	}
	if (initReply{}).commands() != nil || (initReply{}).agents() != nil {
		t.Fatal("a reply without lists must keep the current ones")
	}
}
