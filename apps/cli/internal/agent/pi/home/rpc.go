package home

import "yishan/apps/cli/internal/rpc"

// Register binds the pi provider, skill.* and customize.* methods. A nil
// store also supports registration for contract generation.
func (s *Store) Register(router *rpc.Router) {
	s.registerProviderRPC(router)
	registerSkillRPC(router)
	registerCustomizeRPC(router)
}
