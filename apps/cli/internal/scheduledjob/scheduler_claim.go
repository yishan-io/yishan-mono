package scheduledjob

import "time"

func (s *Scheduler) dueWorker() {
	defer s.workers.Done()
	for {
		select {
		case <-s.ctx.Done():
			return
		case job := <-s.dueJobs:
			if s.ctx.Err() != nil {
				return
			}
			s.claimAndExecute(job)
		}
	}
}

func (s *Scheduler) claimAndExecute(job ScheduledOccurrence) {
	claim, err := s.claimOccurrence(job)
	if err != nil {
		s.clearClaim(job)
		_ = s.Refresh() // A failed claim must return to the authoritative schedule without replaying it.
		return
	}
	if !s.rearmClaimed(job, claim.NextRunAt) {
		return
	}
	s.execute(s.ctx, claim)
	s.clearRunning(job.JobID)
}

func (s *Scheduler) claimOccurrence(job ScheduledOccurrence) (Claim, error) {
	s.api.Lock()
	defer s.api.Unlock()
	return s.claim(s.ctx, job.JobID, job.NextRunAt)
}

func (s *Scheduler) clearClaim(job ScheduledOccurrence) {
	s.mu.Lock()
	defer s.mu.Unlock()
	claiming, exists := s.claiming[job.JobID]
	if exists && claiming.NextRunAt.Equal(job.NextRunAt) {
		delete(s.claiming, job.JobID)
	}
}

func (s *Scheduler) rearmClaimed(job ScheduledOccurrence, nextRunAt time.Time) bool {
	s.mu.Lock()
	if claiming, exists := s.claiming[job.JobID]; !exists || !claiming.NextRunAt.Equal(job.NextRunAt) || s.closed {
		s.mu.Unlock()
		return false
	}
	delete(s.claiming, job.JobID)
	s.running[job.JobID] = true
	s.armDueLocked(job.JobID, nextRunAt)
	s.mu.Unlock()
	s.signalScheduleChanged()
	return true
}

func (s *Scheduler) clearRunning(jobID string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.running, jobID)
}
