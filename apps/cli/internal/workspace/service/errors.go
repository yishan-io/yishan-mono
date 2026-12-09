package service

import (
	"yishan/apps/cli/internal/rpc"
)

func pathExistsError(path string) error {
	return rpc.NewError(rpc.CodeInvalidParams, "a workspace already exists for path: "+path)
}

// errLocalDatabase is the error of a method that needs the local database when
// the daemon runs without one.
func errLocalDatabase() error {
	return rpc.NewError(rpc.CodeServerError, "local database is not configured")
}
