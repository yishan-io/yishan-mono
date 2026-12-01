package service

import (
	"context"

	"yishan/apps/cli/internal/files"
	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/rpc"
)

// registerFile resolves workspace paths and calls the shared file service.
func (s *Service) registerFile(router *rpc.Router) {
	rpc.Register(router, rpc.MethodFileRead, onWorkspaceWith(s, s.readFile))
	rpc.Register(router, rpc.MethodFileList, s.List)
	rpc.Register(router, rpc.MethodFileSearch, onWorkspaceWith(s, s.searchFiles))
	rpc.Register(router, rpc.MethodFileStat, onWorkspaceWith(s, s.statFile))
	rpc.Register(router, rpc.MethodFileWrite, onWorkspaceWith(s, s.writeFile))
	rpc.Register(router, rpc.MethodFileDelete, onWorkspaceWith(s, s.deleteFile))
	rpc.Register(router, rpc.MethodFileMove, onWorkspaceWith(s, s.moveFile))
	rpc.Register(router, rpc.MethodFileMkdir, onWorkspaceWith(s, s.makeDirectory))
	rpc.Register(router, rpc.MethodFileDiff, onWorkspaceWith(s, s.readFileDiff))
}

func (s *Service) readFile(_ context.Context, root string, req rpc.FileReadParams) (rpc.FileReadResult, error) {
	content, err := s.deps.Files.Read(root, req.Path)
	return rpc.FileReadResult{Content: content}, err
}

func (s *Service) searchFiles(
	_ context.Context,
	root string,
	req rpc.FileSearchParams,
) ([]files.FileSearchResult, error) {
	return s.deps.Files.Search(root, req.Query, req.Limit, req.IncludeDirectories)
}

func (s *Service) statFile(_ context.Context, root string, req rpc.FileReadParams) (files.FileEntry, error) {
	return s.deps.Files.Stat(root, req.Path)
}

// writeFile answers the number of bytes written.
func (s *Service) writeFile(_ context.Context, root string, req rpc.FileWriteParams) (int, error) {
	return s.deps.Files.Write(root, req.Path, req.Content, req.Mode)
}

func (s *Service) deleteFile(_ context.Context, root string, req rpc.FileDeleteParams) (rpc.FileDeleteResult, error) {
	return rpc.FileDeleteResult{Deleted: true}, s.deps.Files.Delete(root, req.Path, req.Recursive)
}

func (s *Service) moveFile(_ context.Context, root string, req rpc.FileMoveParams) (rpc.FileMoveResult, error) {
	return rpc.FileMoveResult{Moved: true}, s.deps.Files.Move(root, req.FromPath, req.ToPath)
}

func (s *Service) makeDirectory(_ context.Context, root string, req rpc.FileMkdirParams) (rpc.FileMkdirResult, error) {
	return rpc.FileMkdirResult{Created: true}, s.deps.Files.Mkdir(root, req.Path, req.Parents, req.Mode)
}

func (s *Service) readFileDiff(ctx context.Context, root string, req rpc.FileReadParams) (git.GitDiffContent, error) {
	return s.deps.Files.ReadDiff(ctx, root, req.Path)
}

// FileListResult contains the directory entries and optional freshness.
// IsFresh is set only when the request asks for freshness.
type FileListResult struct {
	Files   []files.FileEntry `json:"files"`
	IsFresh *bool             `json:"isFresh,omitempty"`
}

// List lists a directory of a workspace. The listing is cancelled when the
// daemon shuts down, not only when the caller goes away.
func (s *Service) List(ctx context.Context, req rpc.FileListParams) (FileListResult, error) {
	ws, err := s.GetWorkspace(req.WorkspaceID)
	if err != nil {
		return FileListResult{}, err
	}
	listCtx, cancel := context.WithCancel(ctx)
	defer cancel()
	stop := context.AfterFunc(s.serverContext(), cancel)
	defer stop()
	if err := s.serverContext().Err(); err != nil {
		cancel()
	}
	if req.IncludeFreshness {
		snapshot, err := s.deps.Files.ListSnapshot(listCtx, ws.Path, req.Path, req.Recursive)
		return FileListResult{Files: snapshot.Files, IsFresh: &snapshot.IsFresh}, err
	}
	entries, err := s.deps.Files.List(listCtx, ws.Path, req.Path, req.Recursive)
	return FileListResult{Files: entries}, err
}
