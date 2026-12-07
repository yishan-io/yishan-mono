package pr

import (
	"context"
	"strconv"
	"strings"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/github"
)

// prKey names a pull request: its repository ("owner/name", lower-cased) and
// number.
type prKey struct {
	nameWithOwner string
	number        int
}

func keyOf(nameWithOwner string, number int) prKey {
	return prKey{nameWithOwner: strings.ToLower(nameWithOwner), number: number}
}

// resolveReference turns a pull request reference (a URL, owner/name#number,
// or a number) into its repository and number; a bare number belongs to the
// repository gh resolves for root.
func (t *Tracker) resolveReference(ctx context.Context, root string, reference string) (string, int, error) {
	reference = strings.TrimSpace(reference)
	if nameWithOwner, number, ok := github.ParsePullRequestURL(reference); ok {
		return nameWithOwner, number, nil
	}
	nameWithOwner, numberText, hasRepository := strings.Cut(reference, "#")
	if !hasRepository {
		numberText, nameWithOwner = reference, ""
	}
	number, err := strconv.Atoi(numberText)
	if err != nil || number <= 0 || (hasRepository && nameWithOwner != "" && !strings.Contains(nameWithOwner, "/")) {
		return "", 0, apperror.New(apperror.InvalidParams,
			"expected a pull request URL, owner/name#number or a number: "+reference)
	}
	if nameWithOwner != "" {
		return nameWithOwner, number, nil
	}
	nameWithOwner, err = t.baseRepository(ctx, root)
	return nameWithOwner, number, err
}

// baseRepository returns the repository gh resolves for root, cached.
func (t *Tracker) baseRepository(ctx context.Context, root string) (string, error) {
	t.mu.Lock()
	cached, ok := t.baseRepositories[root]
	t.mu.Unlock()
	if ok {
		return cached, nil
	}
	nameWithOwner, err := t.repositoryResolver(ctx, root)
	if err != nil {
		return "", err
	}
	t.mu.Lock()
	t.baseRepositories[root] = nameWithOwner
	t.mu.Unlock()
	return nameWithOwner, nil
}
