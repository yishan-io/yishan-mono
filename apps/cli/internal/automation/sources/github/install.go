package github

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"

	gh "yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/rpc"
)

const (
	// callTimeout bounds one call to GitHub.
	callTimeout = 30 * time.Second
	// changeTimeout bounds installing or removing a webhook.
	changeTimeout = 2 * time.Minute
)

// hookEvents are the GitHub events a webhook asks for: those eventOf maps.
var hookEvents = []string{
	"pull_request", "pull_request_review", "pull_request_review_comment", "issue_comment", "issues", "workflow_run",
}

const noAdminMessage = "You need admin rights on the repository, and gh needs access to its webhooks. "

// Install adds a webhook to a repository of the user's projects. A repository
// whose webhook works keeps it; any other leftover is replaced. Where gh may
// not add webhooks, the result has the state "no_admin".
//
// The work goes on when the caller goes away, so that no webhook is left on
// GitHub that this machine does not know.
func (s *Service) Install(ctx context.Context, req RepoParams) (Repo, error) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), changeTimeout)
	defer cancel()
	s.changing.Lock()
	defer s.changing.Unlock()
	repo, err := s.repo(ctx, req.Repo)
	if err != nil || repo.State == StateActive {
		return repo, err
	}
	if len(repo.ProjectIDs) == 0 {
		return Repo{}, noProjectError(repo.Repo)
	}
	if err := s.storeDefaultSenders(ctx); err != nil {
		return Repo{}, err
	}
	if err := s.removeHook(ctx, repo.Repo); err != nil {
		return Repo{}, err
	}
	if err := s.installHook(ctx, repo.Repo); err != nil {
		return Repo{}, err
	}
	return s.repo(ctx, repo.Repo)
}

// installHook stores the webhook before it creates it on GitHub: GitHub sends
// a first delivery at once, and a crash in between leaves a row that names the
// webhook to remove.
func (s *Service) installHook(ctx context.Context, repo string) error {
	hook := Hook{ID: uuid.NewString(), Repo: repo, State: StateInstalling, CreatedAt: s.timestamp()}
	var err error
	if hook.URL, hook.Secret, err = s.deps.Issue(ctx, hook.ID); err != nil {
		return fmt.Errorf("get the webhook's URL from the relay: %w", err)
	}
	if err := s.deps.Store.Create(ctx, hook); err != nil {
		return err
	}
	callCtx, cancel := context.WithTimeout(ctx, callTimeout)
	defer cancel()
	githubID, err := s.deps.Client.CreateWebhook(callCtx, repo, gh.NewWebhook{
		URL: hook.URL, Secret: hook.Secret, Events: hookEvents,
	})
	if hasNoAccess(err) {
		return s.storeNoAdmin(ctx, hook, err)
	}
	if err == nil {
		if err = s.deps.Store.SetInstalled(ctx, hook.ID, githubID, s.timestamp()); err == nil {
			return nil
		}
	}
	// The call may have failed after GitHub created the webhook.
	s.undoInstall(ctx, hook, githubID, err)
	return fmt.Errorf("add the webhook to %s: %w", repo, err)
}

// storeNoAdmin replaces the new webhook with a row that has no URL and no
// secret, so it only says why there is no webhook.
func (s *Service) storeNoAdmin(ctx context.Context, hook Hook, cause error) error {
	if err := s.deps.Store.Delete(ctx, hook.ID); err != nil {
		return err
	}
	hook.URL, hook.Secret, hook.State = "", "", StateNoAdmin
	hook.LastError = noAdminMessage + cause.Error()
	return s.deps.Store.Create(ctx, hook)
}

// undoInstall removes what a failed installation left. When that fails too,
// the row stays, so the user can remove or install the webhook again.
func (s *Service) undoInstall(ctx context.Context, hook Hook, githubID int64, cause error) {
	hook.GitHubID = githubID
	err := s.removeFromGitHub(ctx, hook)
	if err == nil {
		err = s.deps.Store.Delete(ctx, hook.ID)
	}
	if err == nil {
		return
	}
	log.Warn().Err(err).Str("repo", hook.Repo).Msg("undo a failed GitHub webhook installation")
	if err := s.deps.Store.SetState(ctx, hook.ID, StateFailing, cause.Error(), s.timestamp()); err != nil {
		log.Warn().Err(err).Str("repo", hook.Repo).Msg("record a failed GitHub webhook installation")
	}
}

// Remove deletes the webhook of a repository, on GitHub and here. A webhook
// that is gone on GitHub, or that gh may no longer see, is only deleted here:
// its secret goes with it, so later deliveries are rejected. When GitHub
// cannot be reached nothing changes, and the user can try again.
func (s *Service) Remove(ctx context.Context, req RepoParams) (rpc.OKResult, error) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), changeTimeout)
	defer cancel()
	s.changing.Lock()
	defer s.changing.Unlock()
	if err := s.removeHook(ctx, req.Repo); err != nil {
		return rpc.OKResult{}, err
	}
	return rpc.OKResult{OK: true}, nil
}

func (s *Service) removeHook(ctx context.Context, repo string) error {
	hook, isStored, err := s.storedHook(ctx, repo)
	if err != nil || !isStored {
		return err
	}
	if err := s.removeFromGitHub(ctx, hook); err != nil {
		return fmt.Errorf("remove the webhook from %s: %w", repo, err)
	}
	return s.deps.Store.Delete(ctx, hook.ID)
}

// removeFromGitHub deletes a webhook on GitHub. Without its id there it looks
// for the webhook's URL, which no other webhook has.
func (s *Service) removeFromGitHub(ctx context.Context, hook Hook) error {
	if hook.URL == "" {
		return nil
	}
	callCtx, cancel := context.WithTimeout(ctx, callTimeout)
	defer cancel()
	id := hook.GitHubID
	if id == 0 {
		found, err := s.deps.Client.FindWebhook(callCtx, hook.Repo, hook.URL)
		if hasNoAccess(err) || (err == nil && found == 0) {
			return nil
		}
		if err != nil {
			return err
		}
		id = found
	}
	if err := s.deps.Client.DeleteWebhook(callCtx, hook.Repo, id); err != nil && !hasNoAccess(err) {
		return err
	}
	return nil
}
