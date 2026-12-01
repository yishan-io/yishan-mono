package scheduledjob

import "yishan/apps/cli/internal/rpc"

// Register binds the scheduled-job methods to their typed implementations.
func (s *Service) Register(router *rpc.Router) {
	rpc.Register(router, rpc.MethodScheduledJobList, s.List)
	rpc.Register(router, rpc.MethodScheduledJobCreate, s.Create)
	rpc.Register(router, rpc.MethodScheduledJobUpdate, s.Update)
	rpc.Register(router, rpc.MethodScheduledJobPause, s.Pause)
	rpc.Register(router, rpc.MethodScheduledJobResume, s.Resume)
	rpc.Register(router, rpc.MethodScheduledJobDelete, s.Delete)
	rpc.Register(router, rpc.MethodScheduledJobListRuns, s.ListRuns)
	rpc.Register(router, rpc.MethodScheduledJobRunNow, s.RunNow)
}
