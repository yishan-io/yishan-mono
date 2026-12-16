package delegation

import (
	"context"
	"fmt"
	"regexp"
	"slices"
	"strings"

	"github.com/Pi-in-Go/PiG/coding/extension"
	"github.com/rs/zerolog/log"
)

// MentionMessageType is the hidden message that tells the parent which roles
// the user mentioned in a prompt.
const MentionMessageType = "subagent_mention"

// mentionPattern finds `@agent-<role>` in a prompt, as the composer inserts it.
var mentionPattern = regexp.MustCompile(`(?:^|\s)@agent-([a-z0-9][a-z0-9_-]*)`)

// mentionHint adds a hidden message to a run whose prompt mentions roles with
// `@agent-<role>`: the parent is asked to hand that work to them with its
// Agent tool. Unknown and disabled roles are left as text.
func (r *Runner) mentionHint(
	_ context.Context, event extension.BeforeAgentStartEvent,
) (extension.BeforeAgentStartEventResult, error) {
	if event.MessageType == extension.BeforeAgentStartCustom {
		return extension.BeforeAgentStartEventResult{}, nil
	}
	roles := r.mentionedRoles(event.Prompt)
	if len(roles) == 0 {
		return extension.BeforeAgentStartEventResult{}, nil
	}
	return extension.BeforeAgentStartEventResult{Message: &extension.CustomMessageRef{
		CustomType: MentionMessageType, Content: mentionText(roles), Display: false,
	}}, nil
}

// mentionedRoles lists the enabled roles the prompt mentions, in order, once each.
func (r *Runner) mentionedRoles(prompt string) []string {
	matches := mentionPattern.FindAllStringSubmatch(prompt, -1)
	if len(matches) == 0 {
		return nil
	}
	listing, err := r.deps.Roles.List()
	if err != nil {
		log.Warn().Err(err).Msg("ys delegation: roles unreadable; mentions left as text")
		return nil
	}
	enabled := map[string]bool{}
	for _, found := range listing.Roles {
		enabled[found.Name] = !found.Disabled
	}
	var roles []string
	for _, match := range matches {
		if name := match[1]; enabled[name] && !slices.Contains(roles, name) {
			roles = append(roles, name)
		}
	}
	return roles
}

func mentionText(roles []string) string {
	quoted := make([]string, len(roles))
	for i, name := range roles {
		quoted[i] = fmt.Sprintf("%q", name)
	}
	return fmt.Sprintf("The user mentioned the subagent role(s) %s with @agent-<role>. "+
		"Hand the work they asked of each to that role with the %s tool (agent: the role's name), "+
		"writing a prompt that holds everything it needs from this conversation.",
		strings.Join(quoted, ", "), ToolName)
}
