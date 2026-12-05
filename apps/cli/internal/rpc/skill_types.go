package rpc

// Wire types for the skill.* namespace.

type SkillNameParams struct {
	Name string `json:"name"`
}

type SkillSourceParams struct {
	Source string `json:"source"`
}
