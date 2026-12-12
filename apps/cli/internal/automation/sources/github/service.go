package github

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/rpc"
)

// RPC methods. All of them are local: a client of the relay cannot call them.
const (
	MethodList       = "githubHook.list"
	MethodInstall    = "githubHook.install"
	MethodRemove     = "githubHook.remove"
	MethodGetSenders = "githubHook.getSenders"
	MethodSetSenders = "githubHook.setSenders"
)

const maxSenders = 100

// Service implements the githubHook.* RPC namespace and receives the
// deliveries to the webhooks.
type Service struct {
	deps Deps
	// changing makes sure one repository is never installed twice.
	changing sync.Mutex
}

// NewService builds the GitHub source.
func NewService(deps Deps) *Service {
	if deps.Now == nil {
		deps.Now = time.Now
	}
	return &Service{deps: deps}
}

// Repo is a GitHub repository of the user's projects and its webhook.
type Repo struct {
	// Repo is "owner/name" in lower case.
	Repo string `json:"repo"`
	// ProjectIDs are the projects of the repository; empty when the webhook
	// outlived them.
	ProjectIDs []string `json:"projectIds"`
	// State is "off", "installing", "active", "failing" or "no_admin".
	State State `json:"state"`
	// Error explains the states "failing" and "no_admin"; else "".
	Error string `json:"error"`
}

// RepoParams names one repository.
type RepoParams struct {
	Repo string `json:"repo"`
}

// Senders are the GitHub users whose events may start automations.
type Senders struct {
	Logins []string `json:"logins"`
}

// Register binds the methods. It works on a nil Service, which only lists
// them.
func (s *Service) Register(router *rpc.Router) {
	rpc.RegisterNoParams(router, MethodList, s.List)
	rpc.Register(router, MethodInstall, s.Install)
	rpc.Register(router, MethodRemove, s.Remove)
	rpc.RegisterNoParams(router, MethodGetSenders, s.GetSenders)
	rpc.Register(router, MethodSetSenders, s.SetSenders)
}

// List returns the GitHub repositories of the user's projects, and those that
// still have a webhook, by name. The states are the last known ones.
func (s *Service) List(ctx context.Context) ([]Repo, error) {
	projects, err := s.deps.Projects(ctx)
	if err != nil {
		return nil, err
	}
	hooks, err := s.deps.Store.List(ctx)
	if err != nil {
		return nil, err
	}
	byName := make(map[string]*Repo)
	entry := func(name string) *Repo {
		if byName[name] == nil {
			byName[name] = &Repo{Repo: name, ProjectIDs: []string{}, State: StateOff}
		}
		return byName[name]
	}
	for _, project := range projects {
		repo := entry(project.Repo)
		repo.ProjectIDs = append(repo.ProjectIDs, project.ID)
	}
	for _, hook := range hooks {
		repo := entry(hook.Repo)
		repo.State, repo.Error = hook.State, hook.LastError
	}
	repos := make([]Repo, 0, len(byName))
	for _, repo := range byName {
		repos = append(repos, *repo)
	}
	slices.SortFunc(repos, func(a, b Repo) int { return strings.Compare(a.Repo, b.Repo) })
	return repos, nil
}

// repo returns one entry of List.
func (s *Service) repo(ctx context.Context, name string) (Repo, error) {
	repos, err := s.List(ctx)
	if err != nil {
		return Repo{}, err
	}
	for _, repo := range repos {
		if repo.Repo == name {
			return repo, nil
		}
	}
	return Repo{}, noProjectError(name)
}

func noProjectError(repo string) error {
	return apperror.New(apperror.NotFound, fmt.Sprintf("no project has the GitHub repository %q", repo))
}

// GetSenders returns the sender allowlist: until one is stored, the user gh is
// signed in as.
func (s *Service) GetSenders(ctx context.Context) (Senders, error) {
	logins, err := s.deps.Store.Senders(ctx)
	if err != nil || len(logins) > 0 {
		return Senders{Logins: logins}, err
	}
	callCtx, cancel := context.WithTimeout(ctx, callTimeout)
	defer cancel()
	login, err := s.deps.Client.Login(callCtx)
	if err != nil {
		return Senders{}, fmt.Errorf("get the user gh is signed in as: %w", err)
	}
	return Senders{Logins: []string{login}}, nil
}

// loginPattern matches a GitHub login, including those of apps ("name[bot]").
var loginPattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]{0,99}(\[bot\])?$`)

// SetSenders replaces the sender allowlist.
func (s *Service) SetSenders(ctx context.Context, req Senders) (Senders, error) {
	logins := make([]string, 0, len(req.Logins))
	for _, login := range req.Logins {
		login = strings.TrimPrefix(strings.TrimSpace(login), "@")
		if !loginPattern.MatchString(login) {
			return Senders{}, apperror.New(apperror.InvalidParams, fmt.Sprintf("%q is not a GitHub login", login))
		}
		if !containsFold(logins, login) {
			logins = append(logins, login)
		}
	}
	if len(logins) == 0 || len(logins) > maxSenders {
		return Senders{}, apperror.New(apperror.InvalidParams, fmt.Sprintf("logins must have 1-%d entries", maxSenders))
	}
	if err := s.deps.Store.SetSenders(ctx, logins); err != nil {
		return Senders{}, err
	}
	return Senders{Logins: logins}, nil
}

// storeDefaultSenders writes the allowlist before the first webhook exists, so
// that taking a delivery never has to ask GitHub.
func (s *Service) storeDefaultSenders(ctx context.Context) error {
	senders, err := s.GetSenders(ctx)
	if err != nil {
		return err
	}
	return s.deps.Store.SetSenders(ctx, senders.Logins)
}

func (s *Service) projectIDs(ctx context.Context, repo string) ([]string, error) {
	projects, err := s.deps.Projects(ctx)
	if err != nil {
		return nil, err
	}
	var ids []string
	for _, project := range projects {
		if project.Repo == repo {
			ids = append(ids, project.ID)
		}
	}
	return ids, nil
}

func (s *Service) timestamp() string {
	return eventhub.FormatTime(s.deps.Now())
}

// storedHook returns the webhook of repo, and false without one.
func (s *Service) storedHook(ctx context.Context, repo string) (Hook, bool, error) {
	hook, err := s.deps.Store.ByRepo(ctx, repo)
	if errors.Is(err, ErrHookNotFound) {
		return Hook{}, false, nil
	}
	return hook, err == nil, err
}

func containsFold(values []string, wanted string) bool {
	return slices.ContainsFunc(values, func(value string) bool { return strings.EqualFold(value, wanted) })
}
