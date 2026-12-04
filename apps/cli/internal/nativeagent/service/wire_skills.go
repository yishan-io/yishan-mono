package service

// MethodAgentSessionListSkills lists the skills a Yishan agent session in a
// cwd loads: the project's .agents/skills (cwd up to its git root), then the
// user's agent-home skills and ~/.agents/skills.
const MethodAgentSessionListSkills = "agentSession.listSkills"

type (
	AgentSessionListSkillsParams struct {
		CWD string `json:"cwd"`
	}
	AgentSessionListSkillsResult struct {
		Skills []AgentSkillInfo `json:"skills"`
	}
	// AgentSkillInfo is one skill. Scope is "project", "user" or "builtin";
	// ModelInvocable is false for a skill only the user invokes.
	AgentSkillInfo struct {
		Name           string `json:"name"`
		Description    string `json:"description"`
		Path           string `json:"path"`
		Scope          string `json:"scope"`
		ModelInvocable bool   `json:"modelInvocable"`
	}
)
