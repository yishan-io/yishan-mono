package pr

import (
	"context"
	"strings"

	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"
)

// jobLog is one read of a failed job's log: done closes once log or err is
// set.
type jobLog struct {
	done chan struct{}
	log  string
	err  error
}

// headJobLogs are the job logs read for a workspace's pull request at one
// head commit; a new head commit starts over.
type headJobLogs struct {
	headSHA string
	logs    map[int64]*jobLog
}

// prefetchJobLogs starts reading, in the background, the logs of the failed
// jobs of a workspace's open pull request, so handing the failure to an agent
// does not wait for GitHub.
func (t *Tracker) prefetchJobLogs(ws workspace.Workspace, pr *workspace.PullRequest) {
	if pr == nil || pr.Complete || strings.EqualFold(pr.GitHubState, "CLOSED") {
		return
	}
	for _, check := range firstJobs(github.FailedChecksOf(pr.Checks)) {
		t.jobLog(ws, pr.NameWithOwner, pr.HeadSHA, check.JobID)
	}
}

// readJobLogs fills in the logs of the failed jobs, the first maxJobLogs,
// read together or taken from what prefetchJobLogs read; a log that cannot be
// read keeps why.
func (t *Tracker) readJobLogs(ctx context.Context, ws workspace.Workspace, feedback *github.PullRequestFeedback) {
	reads := make(map[int]*jobLog, maxJobLogs)
	for index, check := range feedback.FailedChecks {
		if check.JobID != 0 && len(reads) < maxJobLogs {
			reads[index] = t.jobLog(ws, feedback.NameWithOwner, feedback.HeadSHA, check.JobID)
		}
	}
	for index, read := range reads {
		check := &feedback.FailedChecks[index]
		select {
		case <-read.done:
		case <-ctx.Done():
			check.LogError = ctx.Err().Error()
			continue
		}
		if read.err != nil {
			check.LogError = read.err.Error()
			continue
		}
		check.Log = read.log
	}
}

// firstJobs is the first maxJobLogs failed checks that are GitHub Actions
// jobs, whose logs are read.
func firstJobs(failed []github.FailedCheck) []github.FailedCheck {
	jobs := make([]github.FailedCheck, 0, maxJobLogs)
	for _, check := range failed {
		if check.JobID != 0 && len(jobs) < maxJobLogs {
			jobs = append(jobs, check)
		}
	}
	return jobs
}

// jobLog returns the read of a job's log, starting it unless one is running
// or done. A read that failed is forgotten once done, so the next one tries
// again.
func (t *Tracker) jobLog(ws workspace.Workspace, nameWithOwner string, headSHA string, jobID int64) *jobLog {
	t.mu.Lock()
	defer t.mu.Unlock()
	cached := t.jobLogs[ws.ID]
	if cached == nil || cached.headSHA != headSHA {
		cached = &headJobLogs{headSHA: headSHA, logs: make(map[int64]*jobLog)}
		t.jobLogs[ws.ID] = cached
	}
	if read, ok := cached.logs[jobID]; ok {
		return read
	}
	read := &jobLog{done: make(chan struct{})}
	cached.logs[jobID] = read
	t.jobs.Add(1)
	go func() {
		defer t.jobs.Done()
		defer close(read.done)
		ctx, cancel := t.jobContext()
		defer cancel()
		read.log, read.err = t.pullRequests.JobLog(ctx, ws.Path, nameWithOwner, jobID)
		if read.err != nil {
			t.mu.Lock()
			if cached.logs[jobID] == read {
				delete(cached.logs, jobID)
			}
			t.mu.Unlock()
		}
	}()
	return read
}
