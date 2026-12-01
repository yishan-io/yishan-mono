// Package pr owns continuous pull-request observation for tracked workspaces.
// The Tracker type is the single lifecycle owner of the poll loop and refresh
// coordination. Branch and remote facts come from git.Client and git.RemoteHost,
// pull requests from github.Client; the tracker decides from their typed errors
// (git.ErrNotOnBranch, github.ErrUnsupportedRepository), never from command
// output. Persistence goes through consumer-owned hooks.
package pr
