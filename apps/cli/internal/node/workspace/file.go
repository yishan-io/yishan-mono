package workspace

import (
	"context"

	"yishan/apps/cli/internal/files"
	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace/instance"
)

// registerFile registers the file.* methods. Each one resolves the workspace
// handle and calls one file operation on it; only file.list has more logic
// (a cancellation tied to the daemon lifetime), so it stays a Service method.
func (s *Service) registerFile(router *rpc.Router) {
	rpc.Register(router, rpc.MethodFileRead, onWorkspaceWith(s, readFile))
	rpc.Register(router, rpc.MethodFileList, s.List)
	rpc.Register(router, rpc.MethodFileSearch, onWorkspaceWith(s, searchFiles))
	rpc.Register(router, rpc.MethodFileStat, onWorkspaceWith(s, statFile))
	rpc.Register(router, rpc.MethodFileWrite, onWorkspaceWith(s, writeFile))
	rpc.Register(router, rpc.MethodFileDelete, onWorkspaceWith(s, deleteFile))
	rpc.Register(router, rpc.MethodFileMove, onWorkspaceWith(s, moveFile))
	rpc.Register(router, rpc.MethodFileMkdir, onWorkspaceWith(s, makeDirectory))
	rpc.Register(router, rpc.MethodFileDiff, onWorkspaceWith(s, readFileDiff))
}

func readFile(_ context.Context, h instance.Handle, req rpc.FileReadParams) (rpc.FileReadResult, error) {
	content, err := h.FileRead(req.Path)
	return rpc.FileReadResult{Content: content}, err
}

func searchFiles(_ context.Context, h instance.Handle, req rpc.FileSearchParams) ([]files.FileSearchResult, error) {
	return h.FileSearch(req.Query, req.Limit, req.IncludeDirectories)
}

func statFile(_ context.Context, h instance.Handle, req rpc.FileReadParams) (files.FileEntry, error) {
	return h.FileStat(req.Path)
}

// writeFile answers the number of bytes written.
func writeFile(_ context.Context, h instance.Handle, req rpc.FileWriteParams) (int, error) {
	return h.FileWrite(req.Path, req.Content, req.Mode)
}

func deleteFile(_ context.Context, h instance.Handle, req rpc.FileDeleteParams) (rpc.FileDeleteResult, error) {
	return rpc.FileDeleteResult{Deleted: true}, h.FileDelete(req.Path, req.Recursive)
}

func moveFile(_ context.Context, h instance.Handle, req rpc.FileMoveParams) (rpc.FileMoveResult, error) {
	return rpc.FileMoveResult{Moved: true}, h.FileMove(req.FromPath, req.ToPath)
}

func makeDirectory(_ context.Context, h instance.Handle, req rpc.FileMkdirParams) (rpc.FileMkdirResult, error) {
	return rpc.FileMkdirResult{Created: true}, h.FileMkdir(req.Path, req.Parents, req.Mode)
}

func readFileDiff(ctx context.Context, h instance.Handle, req rpc.FileReadParams) (git.GitDiffContent, error) {
	return h.FileReadDiff(ctx, req.Path)
}

// List lists a directory of a workspace. The listing is cancelled when the
// daemon shuts down, not only when the caller goes away.
func (s *Service) List(ctx context.Context, req rpc.FileListParams) (rpc.FileListResult, error) {
	handle, err := s.HandleFor(req.WorkspaceID)
	if err != nil {
		return rpc.FileListResult{}, err
	}
	listCtx, cancel := context.WithCancel(ctx)
	defer cancel()
	stop := context.AfterFunc(s.serverContext(), cancel)
	defer stop()
	if err := s.serverContext().Err(); err != nil {
		cancel()
	}
	if req.IncludeFreshness {
		snapshot, err := handle.FileListSnapshot(listCtx, req.Path, req.Recursive)
		return rpc.FileListResult{Files: snapshot.Files, IsFresh: &snapshot.IsFresh}, err
	}
	entries, err := handle.FileList(listCtx, req.Path, req.Recursive)
	return rpc.FileListResult{Files: entries}, err
}
