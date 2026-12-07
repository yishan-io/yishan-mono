package github

import (
	"context"
	"regexp"
	"strconv"
	"strings"
)

// Bounds on the end of a job log handed to an agent.
const (
	maxJobLogLines = 80
	maxJobLogBytes = 8000
)

// FailedCheck is a check of the head commit that failed. A GitHub Actions
// job has a JobID, whose log JobLog reads; a commit status (an external CI)
// has only its description and link.
type FailedCheck struct {
	Name     string `json:"name"`
	Workflow string `json:"workflow,omitempty"`
	// Conclusion is the check run's conclusion (FAILURE, TIMED_OUT, ...) or
	// the commit status's state (FAILURE, ERROR).
	Conclusion  string `json:"conclusion"`
	Description string `json:"description,omitempty"`
	URL         string `json:"url,omitempty"`
	JobID       int64  `json:"jobId,omitempty"`
	// Log is the end of the job's log, once read; LogError says why it could
	// not be read.
	Log      string `json:"log,omitempty"`
	LogError string `json:"logError,omitempty"`
}

type graphQLFeedbackCommit struct {
	Commit struct {
		StatusCheckRollup *struct {
			Contexts graphQLNodes[graphQLFeedbackCheck] `json:"contexts"`
		} `json:"statusCheckRollup"`
	} `json:"commit"`
}

type graphQLFeedbackCheck struct {
	TypeName   string `json:"__typename"`
	Name       string `json:"name"`
	Conclusion string `json:"conclusion"`
	Title      string `json:"title"`
	DetailsURL string `json:"detailsUrl"`
	DatabaseID int64  `json:"databaseId"`
	CheckSuite *struct {
		WorkflowRun *struct {
			Workflow struct {
				Name string `json:"name"`
			} `json:"workflow"`
		} `json:"workflowRun"`
	} `json:"checkSuite"`
	Context     string `json:"context"`
	State       string `json:"state"`
	Description string `json:"description"`
	TargetURL   string `json:"targetUrl"`
}

var failedConclusions = map[string]bool{
	"FAILURE":         true,
	"TIMED_OUT":       true,
	"CANCELLED":       true,
	"ACTION_REQUIRED": true,
	"STARTUP_FAILURE": true,
	"ERROR":           true,
}

// failedChecks picks the failed checks of the last commit; of a job run more
// than once, its latest run counts.
func failedChecks(commits graphQLNodes[graphQLFeedbackCommit]) []FailedCheck {
	failed := []FailedCheck{}
	if len(commits.Nodes) == 0 || commits.Nodes[0].Commit.StatusCheckRollup == nil {
		return failed
	}
	contexts := latestRuns(commits.Nodes[0].Commit.StatusCheckRollup.Contexts.Nodes,
		func(check graphQLFeedbackCheck) (string, int64) {
			if check.CheckSuite == nil || check.CheckSuite.WorkflowRun == nil {
				return "", 0
			}
			return check.CheckSuite.WorkflowRun.Workflow.Name + "\x00" + check.Name, check.DatabaseID
		})
	for _, check := range contexts {
		if check.TypeName == "StatusContext" {
			if failedConclusions[check.State] {
				failed = append(failed, FailedCheck{Name: check.Context, Conclusion: check.State,
					Description: check.Description, URL: check.TargetURL})
			}
			continue
		}
		if failedConclusions[check.Conclusion] {
			failed = append(failed, check.toFailedCheck())
		}
	}
	return failed
}

// FailedChecksOf picks the failed checks of a pull request as last read.
func FailedChecksOf(checks []PullRequestCheck) []FailedCheck {
	failed := []FailedCheck{}
	for _, check := range checks {
		if failedConclusions[strings.ToUpper(check.State)] {
			failed = append(failed, FailedCheck{
				Name: check.Name, Workflow: check.Workflow, Conclusion: check.State,
				Description: check.Description, URL: check.URL, JobID: check.JobID,
			})
		}
	}
	return failed
}

func (check graphQLFeedbackCheck) toFailedCheck() FailedCheck {
	failed := FailedCheck{Name: check.Name, Conclusion: check.Conclusion, Description: check.Title,
		URL: check.DetailsURL}
	// Only a GitHub Actions check run is a job with a log; its id is the job's.
	if check.CheckSuite != nil && check.CheckSuite.WorkflowRun != nil {
		failed.Workflow = check.CheckSuite.WorkflowRun.Workflow.Name
		failed.JobID = check.DatabaseID
	}
	return failed
}

// JobLog reads the end of a GitHub Actions job's log in nameWithOwner: up to
// its last error line, without timestamps and colors.
func (c *Client) JobLog(ctx context.Context, root string, nameWithOwner string, jobID int64) (string, error) {
	path := "repos/" + nameWithOwner + "/actions/jobs/" + strconv.FormatInt(jobID, 10) + "/logs"
	stdout, stderr, err := c.ghRun(ctx, root, "api", path)
	if err != nil {
		message := strings.TrimSpace(string(stderr))
		if message == "" {
			return "", ClassifyFailure(err)
		}
		return "", classifyOutput(message)
	}
	return logTail(string(stdout)), nil
}

var (
	logTimestamp = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z ?`)
	ansiEscape   = regexp.MustCompile(`\x1b\[[0-9;]*[A-Za-z]`)
)

// logTail is the part of a job log that explains a failure: it ends at the
// last "##[error]" line (the cleanup steps after it say nothing) and keeps
// the maxJobLogLines lines before, at most maxJobLogBytes.
func logTail(log string) string {
	lines := strings.Split(strings.ReplaceAll(log, "\r\n", "\n"), "\n")
	end := len(lines)
	for index := len(lines) - 1; index >= 0; index-- {
		if strings.Contains(lines[index], "##[error]") {
			end = index + 1
			break
		}
	}
	start := max(0, end-maxJobLogLines)
	kept := make([]string, 0, end-start)
	for _, line := range lines[start:end] {
		kept = append(kept, ansiEscape.ReplaceAllString(logTimestamp.ReplaceAllString(line, ""), ""))
	}
	tail := strings.TrimSpace(strings.Join(kept, "\n"))
	if len(tail) > maxJobLogBytes {
		tail = tail[len(tail)-maxJobLogBytes:]
		if cut := strings.IndexByte(tail, '\n'); cut >= 0 {
			tail = tail[cut+1:]
		}
	}
	return tail
}
