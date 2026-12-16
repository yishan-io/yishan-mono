package delegation

import (
	"strings"
	"testing"

	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/role"
	"yishan/apps/cli/internal/nativeagent/session"
)

// mentionParent prompts a parent that knows an enabled explore role and a
// disabled plan role, and returns its messages after the reply.
func mentionParent(t *testing.T, prompt string) []conversation.Message {
	t.Helper()
	f := newAgentFixture(t)
	plan := testRole("plan", role.AccessRead)
	plan.Disabled = true
	f.runner(t, roleSet{"explore": testRole("explore", role.AccessRead), "plan": plan}, nil)
	parent := f.parent(t, f.fauxModel(t, reply("ok")))
	_, err := parent.Prompt(t.Context(), prompt, session.PromptOptions{})
	mustNoErr(t, err)
	return eventually(t, parent, func(messages []conversation.Message) bool {
		return lastAssistantText(messages) == "ok"
	})
}

func mentionMessage(messages []conversation.Message) *conversation.Message {
	return find(messages, func(m conversation.Message) bool { return m.CustomType == MentionMessageType })
}

func TestMentionedRoleAddsHiddenHint(t *testing.T) {
	messages := mentionParent(t, "@agent-explore find the config, then @agent-explore again")
	hint := mentionMessage(messages)
	if hint == nil {
		t.Fatalf("no mention hint in %+v", messages)
	}
	text := conversation.TextOf(hint)
	if hint.Display || !strings.Contains(text, `"explore"`) || strings.Count(text, "explore") != 1 {
		t.Fatalf("hint = %+v (%q)", hint, text)
	}
	user := find(messages, func(m conversation.Message) bool { return m.Role == conversation.RoleUser })
	if user == nil || !strings.HasPrefix(conversation.TextOf(user), "@agent-explore") {
		t.Fatalf("the prompt should stay as typed: %+v", user)
	}
}

func TestUnknownOrDisabledRoleAddsNoHint(t *testing.T) {
	for _, prompt := range []string{"@agent-nobody look", "@agent-plan look", "mail me@agent-explore.dev"} {
		if hint := mentionMessage(mentionParent(t, prompt)); hint != nil {
			t.Fatalf("%q: unexpected hint %+v", prompt, hint)
		}
	}
}
